// How the inputs of an operation are read from a request and passed to its service. Both styles
// declare the same values on their handlers; only the attributes differ.
import type { Program, Type } from "@typespec/compiler";
import { reportDiagnostic } from "../../lib.js";
import type {
  ApiModel,
  EncodingModel,
  HeldConstraint,
  OperationModel,
  ParameterModel,
  TypeRef,
} from "../../model/types.js";
import type { Names } from "../../naming/names.js";
import type { OperationName } from "../../naming/services.js";
import { isForm, isJson, isXml, type BodyShapes } from "./body-formats.js";
import { canEncode, encodedBody, isBytes, valueOptions } from "./encoded-bodies.js";
import { readFile } from "./files.js";
import { isReference } from "./references.js";
import { mapScalar, numberLiteral, systemTypes } from "./scalars.js";
import {
  construct,
  heldChecks,
  holds,
  holdsFloat,
  modelsWithin,
  uncheckedConstraints,
  validationAttributes,
} from "./validation.js";
import type { TypeText } from "./services.js";
import { stringLiteral } from "./writer.js";

const charLiteral = (text: string) => (text === "\n" ? "'\\n'" : `'${text}'`);

/** The text that joins the items of a list, for each encoding of an array. */
const delimiters: Record<string, string> = {
  "ArrayEncoding.commaDelimited": ",",
  "ArrayEncoding.spaceDelimited": " ",
  "ArrayEncoding.pipeDelimited": "|",
  "ArrayEncoding.newlineDelimited": "\n",
};

export type Source =
  "route" | "query" | "header" | "body" | "checks" | "service" | "context" | "cancellation";

/** A parameter of a handler. */
export interface HandlerParameter {
  source: Source;
  /** The name on the wire, for a value of the route, query or headers. */
  wireName?: string;
  type: string;
  name: string;
  /** Validation attributes, which ASP.NET Core checks before calling the handler. */
  attributes?: string[];
}

export interface Binding {
  parameters: HandlerParameter[];
  /** What the service method is given, in order. */
  values: string[];
  /** Content types of a body that is read by hand, which the endpoint must declare. */
  accepts: string[];
  /** Set when form or XML bodies are turned into JSON: the shape and content types. */
  converted?: { shape: string; types: string[] };
  /** `typeof` the body, which a declared content type is said to hold. */
  bodyType?: string;
  /** The expressions making the constraints of each parameter, by its position. */
  checks: Map<number, string[]>;
  /** The values ASP.NET Core does not bind that have constraints, for it to check with its own. */
  handChecks: HandCheck[];
  /** The name of the handler's parameter that has them checked, when there are any. */
  checksName: string;
  /** How the handler reaches the request's context. */
  context: string;
  /** Names the handler can use for the service's result and a case of it. */
  result: string;
  found: string;
}

/** An expression that reads a value and checks it. */
export interface HandCheck {
  value: string;
  /** True when the expression awaits, as reading a body does. */
  waits: boolean;
}

/** How the text of one value becomes C#. */
interface Reader {
  /** The C# type of the value. */
  type: string;
  /** True when ASP.NET Core reads the type as the spec writes it. */
  native: boolean;
  /** An expression reading the given text. */
  read(text: string): string;
}

const nativeTypes = new Set(
  "string bool sbyte short int long byte ushort uint ulong float double decimal".split(" "),
);

/** The limits on what a parameter holds, which never include `null`, as it cannot carry one. */
const sendable = (held: HeldConstraint[] = []) => held.filter((limit) => !limit.notNull);

/** The text decoded, or as it is when it holds a "%" that is not an escape. */
function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** The names of the query that a URI template writes itself, as in "?fixed=true{&param*}". */
function literalQuery(template: string): string[] {
  const written = template.replace(/\{[^}]*\}/g, "&");
  const at = written.indexOf("?");
  if (at < 0) return [];
  return written
    .slice(at + 1)
    .split("&")
    .filter(Boolean)
    .map((pair) => decoded(pair.split("=")[0]));
}

/** Types whose text holds a ".", which an exploded label splits at. */
const dotted = new Set([
  "float",
  "double",
  "decimal",
  "global::System.DateTimeOffset",
  "global::System.TimeOnly",
  "global::System.TimeSpan",
]);

const nullable = (type: string) => (type.endsWith("?") ? type : `${type}?`);

const bare = (ref: TypeRef): TypeRef => (ref.kind === "nullable" ? bare(ref.type) : ref);

/** What a document and a declared content type say a file holds. */
const streamType = "typeof(global::System.IO.Stream)";

export function bindingWriter(
  program: Program,
  model: ApiModel,
  rootNamespace: string,
  names: Names,
  typeOf: TypeText,
  shapes: BodyShapes,
  /** A controller holds its service and context, so its actions declare neither. */
  controllers = false,
) {
  const parameters = `global::${rootNamespace}.Requests.Parameters`;
  /** The names in the query of the API keys that a caller may sign in to an operation with. */
  const queryKeysOf = new Map(
    model.services.flatMap(({ authSchemes, groups }) => {
      const names = new Map(
        authSchemes
          .filter((scheme) => scheme.type === "apiKey" && scheme.in === "query")
          .map(({ id, name }) => [id, name ?? ""]),
      );
      return groups
        .flatMap((group) => group.operations)
        .map((operation): [OperationModel, string[]] => {
          const found = operation.auth.flatMap(({ requirements }) =>
            requirements.flatMap(({ scheme }) => names.get(scheme) ?? []),
          );
          return [operation, [...new Set(found)]];
        });
    }),
  );

  function refuse(what: string, target: Type): undefined {
    reportDiagnostic(program, { code: "unsupported-type", format: { kind: what }, target });
    return undefined;
  }

  /** A reader that parses text as the JSON of the type would be read. */
  function parsed(type: string, name: string, number: boolean, converter?: string): Reader {
    const generic = converter ? `${type}, ${converter}` : type;
    return {
      type,
      native: false,
      read: (text) => `${parameters}.Value<${generic}>(${text}, ${number}, ${stringLiteral(name)})`,
    };
  }

  function scalarReader(
    builtin: string,
    encoding: EncodingModel | undefined,
    wireName: string,
    target: Type,
  ): Reader | undefined {
    const mapped = mapScalar(builtin, encoding);
    if (!mapped) return refuse(`${builtin} with this encoding`, target);
    const type = systemTypes.has(mapped.type) ? `global::System.${mapped.type}` : mapped.type;
    if (type === "string") return { type, native: true, read: (text) => text };
    if (nativeTypes.has(type)) return { ...parsed(type, wireName, true), native: true };
    const converter = mapped.attributes
      .map((attribute) => /^JsonConverter\(typeof\((\w+)\)\)$/.exec(attribute)?.[1])
      .find(Boolean);
    const number = encoding !== undefined && encoding.wireType !== "string";
    return parsed(
      type,
      wireName,
      number,
      converter && `global::${rootNamespace}.Serialization.${converter}`,
    );
  }

  function reader(
    ref: TypeRef,
    encoding: EncodingModel | undefined,
    wireName: string,
    target: Type,
  ): Reader | undefined {
    const value = bare(ref);
    if (value.kind === "scalar") return scalarReader(value.name, encoding, wireName, target);
    if (value.kind === "literal") {
      const type = typeOf(value, target)!;
      return type === "string"
        ? { type, native: true, read: (text) => text }
        : { ...parsed(type, wireName, true), native: true };
    }
    if (value.kind !== "named" && value.kind !== "enumMember") {
      return refuse(`${value.kind} in a ${wireName} parameter`, target);
    }
    const declared = model.types.get(value.kind === "named" ? value.id : value.enum)!;
    if (declared.kind === "scalar") {
      return declared.builtin
        ? scalarReader(declared.builtin, encoding, wireName, target)
        : refuse(`scalar "${declared.name}" that derives from no built-in`, target);
    }
    const type = typeOf(value, target)!;
    if (declared.kind === "enum") {
      return parsed(type, wireName, typeof declared.members[0]?.value === "number");
    }
    // A union of strings is read from its text; other unions have no one way to be written.
    const strings =
      declared.kind === "union" &&
      declared.variants.every(({ type: variant }) =>
        variant.kind === "literal"
          ? typeof variant.value === "string"
          : variant.kind === "scalar" && variant.name === "string",
      );
    return strings
      ? parsed(type, wireName, false)
      : refuse(`${declared.kind} in a parameter`, target);
  }

  /** The default of a native value, as a C# literal. */
  function literal(value: unknown, type: string): string | undefined {
    if (type === "string") return typeof value === "string" ? stringLiteral(value) : undefined;
    if (type === "bool") return typeof value === "boolean" ? String(value) : undefined;
    const builtin: Record<string, string> = {
      sbyte: "int8",
      short: "int16",
      int: "int32",
      long: "int64",
      byte: "uint8",
      ushort: "uint16",
      uint: "uint32",
      ulong: "uint64",
      float: "float32",
      double: "float64",
      decimal: "decimal",
    };
    return typeof value === "number" || typeof value === "string"
      ? numberLiteral(String(value), builtin[type])
      : undefined;
  }

  /** The default of a value, as the text a request would hold. */
  function defaultText(value: unknown, encoding: EncodingModel | undefined): string | undefined {
    if (!["string", "number", "boolean"].includes(typeof value)) return undefined;
    // The default is given as ISO 8601, whatever the date is encoded as in a header.
    if (encoding?.name === "rfc7231" && !Number.isNaN(Date.parse(String(value)))) {
      return new Date(String(value)).toUTCString();
    }
    return String(value);
  }

  function notApplied(input: ParameterModel) {
    reportDiagnostic(program, {
      code: "unsupported-type",
      format: { kind: `default value of the parameter "${input.name}"` },
      target: input.source,
    });
  }

  /** The expression reading the text of a cookie. */
  const cookieText = (context: string, name: string) =>
    `${parameters}.Cookie(${context}.Request, ${stringLiteral(name)})`;

  /** True for a value written as an exploded label, which is split at each ".". */
  const splitsAtDots = (input: ParameterModel) =>
    input.in === "path" && input.style === "label" && !!input.explode;

  /** What a value can hold that an exploded label cannot tell from its separator, or undefined. */
  function dottedValue(item: Reader, encoding: EncodingModel | undefined): string | undefined {
    return dotted.has(item.type) && !/^u?int/.test(encoding?.wireType ?? "")
      ? `${item.type.replace("global::System.", "")}, which can hold a "."`
      : undefined;
  }

  function bindList(
    input: ParameterModel,
    element: TypeRef,
    name: string,
    context: string,
    /** What joins the items, when the list is encoded as delimited. */
    delimiter?: string,
  ): { parameter?: HandlerParameter; value: string } | undefined {
    // The encoding of a list says how it is joined, and not how its items are written.
    const itemEncoding = delimiter === undefined ? input.encoding : undefined;
    const item = reader(element, itemEncoding, input.wireName, input.source);
    if (!item) return undefined;
    // An exploded label list is split at each ".", which these items hold in their own text.
    if (splitsAtDots(input)) {
      const problem = dottedValue(item, itemEncoding);
      if (problem) return refuse(`exploded label list of ${problem}`, input.source);
    }
    const itemType = element.kind === "nullable" ? nullable(item.type) : item.type;
    const convert = (list: string) =>
      item.type === "string"
        ? list
        : `${parameters}.List<${itemType}>(${list}, item => ${item.read("item")})`;
    // The wire text of each item of the default.
    const items = Array.isArray(input.default)
      ? input.default.map((value) => defaultText(value, itemEncoding))
      : undefined;
    if (input.default !== undefined && (!items || items.includes(undefined))) notApplied(input);
    const fallback =
      items && `new string[] { ${items.map((text) => stringLiteral(text ?? "")).join(", ")} }`;
    const optional = input.optional && input.default === undefined;

    // A repeated query value is a list already.
    if (input.in === "query" && input.explode) {
      const bound = item.native ? itemType : "string";
      const parameter: HandlerParameter = {
        source: "query",
        wireName: input.wireName,
        type: `${bound}[]`,
        name,
      };
      const list = item.native ? name : convert(name);
      const other = fallback && (item.native ? convert(fallback) : convert(fallback));
      // An empty list cannot be written, so none sent is none given.
      const value = other
        ? `${name}.Length == 0 ? ${other} : ${list}`
        : optional
          ? `${name}.Length == 0 ? null : ${list}`
          : list;
      return { parameter, value };
    }

    const headers = input.in === "header";
    // An HTTP date holds a comma of its own.
    // An exploded label or matrix list is joined as its style says (RFC 6570). Without explode,
    // both are written with commas, as `;ids=a,b`.
    const joiner =
      input.in !== "path" || !input.explode
        ? delimiter === ","
          ? undefined
          : delimiter
        : input.style === "label"
          ? "."
          : input.style === "matrix"
            ? `;${input.wireName}=`
            : input.style === "path"
              ? "/"
              : undefined;
    const split = (text: string) =>
      input.encoding?.name === "rfc7231"
        ? `${parameters}.SplitDates(${text})`
        : joiner
          ? `${parameters}.SplitBy(${text}, ${stringLiteral(joiner)}${headers ? ", true" : ""})`
          : `${parameters}.Split(${text}, ${headers})`;
    if (input.in === "cookie") {
      const text = cookieText(context, input.wireName);
      const sent = `${parameters}.Required(${text}, ${stringLiteral(input.wireName)})`;
      const value = fallback
        ? `${text} is { } ${name} ? ${convert(split(name))} : ${convert(fallback)}`
        : optional
          ? `${text} is { } ${name} ? ${convert(split(name))} : null`
          : convert(split(sent));
      return { value };
    }
    const parameter: HandlerParameter = {
      source: input.in === "path" ? "route" : input.in,
      wireName: input.wireName,
      type: input.optional || input.default !== undefined ? "string?" : "string",
      name,
    };
    const value = fallback
      ? `${name} is null ? ${convert(fallback)} : ${convert(split(name))}`
      : optional
        ? `${name} is null ? null : ${convert(split(name))}`
        : convert(split(name));
    return { parameter, value };
  }

  function isModel(type: TypeRef): boolean {
    return type.kind === "named" && model.types.get(type.id)?.kind === "model";
  }

  /**
   * A record or model written as one value, as pairs of a name and a value: "a,1,b,2", or "a=1,b=2"
   * when exploded. An exploded query holds the pairs as its own names. A model is made from the
   * properties that it is sent.
   */
  function bindObject(
    input: ParameterModel,
    type: TypeRef,
    name: string,
    context: string,
    except: string[],
  ): { parameter?: HandlerParameter; value: string } | undefined {
    const what = type.kind === "record" ? "record" : "model";
    if (input.in === "header" || input.in === "cookie") {
      return refuse(`${what} in a ${input.in} parameter`, input.source);
    }
    if (input.default !== undefined) {
      return refuse(`default value of the ${what} parameter "${input.name}"`, input.source);
    }
    let build: ((pairs: string) => string) | undefined;
    if (type.kind === "record") {
      const item = reader(type.value, input.encoding, input.wireName, input.source);
      if (!item) return undefined;
      const problem = splitsAtDots(input) && dottedValue(item, input.encoding);
      if (problem) return refuse(`exploded label record of ${problem}`, input.source);
      build = (pairs) => `${parameters}.Map(${pairs}, item => ${item.read("item")})`;
    } else if (type.kind === "named") {
      build = modelOf(type.id, input);
      if (!build) return undefined;
    } else return undefined;

    const optional = input.optional;
    const exploded = input.explode;
    if (input.in === "query" && exploded) {
      const pairs = `${parameters}.Query(${context}.Request${except.map((n) => `, ${stringLiteral(n)}`).join("")})`;
      // Without a name that is sent, an optional value is not given.
      const value = optional
        ? `${parameters}.Query(${context}.Request${except.map((n) => `, ${stringLiteral(n)}`).join("")}) is { Count: > 0 } ${name} ? ${build(name)} : null`
        : build(pairs);
      return { value };
    }
    const separators: Record<string, string> = { path: "/", label: ".", matrix: ";" };
    const separator = separators[input.in === "path" ? (input.style ?? "") : ""] ?? ",";
    const split = (text: string) =>
      exploded
        ? `${parameters}.Entries(${text}, ${stringLiteral(separator)})`
        : `${parameters}.Pairs(${text})`;
    const parameter: HandlerParameter = {
      source: input.in === "path" ? "route" : "query",
      wireName: input.wireName,
      type: optional ? "string?" : "string",
      name,
    };
    const value = optional ? `${name} is null ? null : ${build(split(name))}` : build(split(name));
    return { parameter, value };
  }

  /** Makes a model from the pairs of its properties, which are text, numbers and enums. */
  function modelOf(id: string, input: ParameterModel): ((pairs: string) => string) | undefined {
    const declared = model.types.get(id);
    if (declared?.kind !== "model") return undefined;
    if (declared.base || declared.discriminator || declared.additionalProperties) {
      return refuse(
        "model that extends another, or holds more properties, in a parameter",
        input.source,
      ) as undefined;
    }
    const assignments: string[] = [];
    const members = names.members.get(id)!;
    for (const [index, property] of declared.properties.entries()) {
      const item = reader(property.type, property.encoding, property.wireName, input.source);
      if (!item) return undefined;
      const problem = splitsAtDots(input) && dottedValue(item, property.encoding);
      if (problem) {
        return refuse(
          `exploded label model with the property "${property.name}" of ${problem}`,
          input.source,
        ) as undefined;
      }
      if (property.default !== undefined) {
        return refuse(
          `default value of the property "${property.name}" in a parameter`,
          input.source,
        ) as undefined;
      }
      const wire = stringLiteral(property.wireName);
      const text = `${parameters}.Field(fields, ${wire})`;
      const member = members.get(property.name)!;
      assignments.push(
        property.optional
          ? `${member} = ${text} is { } text${index} ? ${item.read(`text${index}`)} : null`
          : `${member} = ${item.read(`${parameters}.Required(${text}, ${wire})`)}`,
      );
    }
    const type = typeOf({ kind: "named", id }, input.source);
    if (!type) return undefined;
    return (pairs) =>
      `${parameters}.Make(${pairs}, fields => new ${type} { ${assignments.join(", ")} })`;
  }

  function bindParameter(
    input: ParameterModel,
    name: string,
    context: string,
    /** Where the text is read from, when the handler does not declare it. */
    held?: string,
    /** The names of the query that other values of the operation read. */
    except: string[] = [],
  ): { parameter?: HandlerParameter; value: string } | undefined {
    const type = bare(input.type);
    if (type.kind === "array") {
      const delimiter = input.encoding?.name ? delimiters[input.encoding.name] : undefined;
      if (input.encoding?.name?.startsWith("ArrayEncoding.") && delimiter === undefined) {
        return refuse(`array parameter encoded as ${input.encoding.name}`, input.source);
      }
      // A header cannot hold a line break.
      if (delimiter === "\n" && input.in === "header") {
        return refuse(`header list encoded as ${input.encoding!.name}`, input.source);
      }
      return bindList(input, type.element, name, context, delimiter);
    }
    if (type.kind === "record" || isModel(type)) {
      return bindObject(input, type, name, context, except);
    }
    const found = reader(input.type, input.encoding, input.wireName, input.source);
    if (!found) return undefined;
    const optional = input.optional || input.default !== undefined;
    const given = input.default;

    // A cookie is never declared on the handler, so its location is never one.
    const location = input.in === "path" ? "route" : (input.in as "query" | "header");
    const stored = input.in === "cookie" ? cookieText(context, input.wireName) : held;

    if (!stored && found.native) {
      const parameter: HandlerParameter = {
        source: location,
        wireName: input.wireName,
        // A required value must be sent, even when the service may be given null.
        type: optional ? nullable(found.type) : found.type,
        name,
      };
      if (given === undefined || given === null) return { parameter, value: name };
      const other = literal(given, found.type);
      if (other === undefined) notApplied(input);
      return { parameter, value: `${name} ?? ${other}` };
    }

    const text =
      given === undefined || given === null ? undefined : defaultText(given, input.encoding);
    if (given !== undefined && given !== null && text === undefined) notApplied(input);
    const missing = text === undefined ? undefined : stringLiteral(text);
    if (stored) {
      const value = missing
        ? found.read(`${stored} ?? ${missing}`)
        : optional
          ? `${stored} is { } ${name} ? ${found.read(name)} : null`
          : found.read(`${parameters}.Required(${stored}, ${stringLiteral(input.wireName)})`);
      return { value };
    }
    const parameter: HandlerParameter = {
      source: location,
      wireName: input.wireName,
      type: optional ? "string?" : "string",
      name,
    };
    const value = missing
      ? found.read(`${name} ?? ${missing}`)
      : optional
        ? `${name} is null ? null : ${found.read(name)}`
        : found.read(name);
    return { parameter, value };
  }

  /**
   * Adds the checks of a parameter. ASP.NET Core checks those on a handler's parameter. A list's
   * items are counted there too, and checked again once read, as is a default; a cookie, which
   * no handler declares, is checked only once read.
   */
  function constrain(
    input: ParameterModel,
    bound: { parameter?: HandlerParameter; value: string },
    given: { name: string; type: string },
  ): { parameter?: HandlerParameter; value: string } {
    const kind = holds(model, input.type);
    const namespace = `global::${rootNamespace}.Validation`;
    const list = sendable(input.heldConstraints);
    const held = heldChecks(list, namespace);
    for (const name of [
      ...uncheckedConstraints(input.constraints ?? {}, kind),
      ...held.unchecked,
    ]) {
      reportDiagnostic(program, {
        code: "constraint-not-checked",
        format: { name },
        target: input.source,
      });
    }
    const own = validationAttributes(input.constraints ?? {}, kind, namespace);
    const type = bare(input.type);
    // A record or model is built here, so what its values and properties must meet is checked on
    // what is built, as a list's items are, and not on the text that the handler declares.
    const object = type.kind === "record" || isModel(type);
    const attributes = [
      ...own,
      ...held.attributes,
      ...(isModel(type) ? [`${namespace}.ModelsWithin(Top = true)`] : []),
    ];
    if (attributes.length === 0) return bound;
    if (object) return { ...bound, value: check(bound.value, given, attributes) };
    if (bound.parameter && kind !== "array") {
      return { ...bound, parameter: { ...bound.parameter, attributes } };
    }
    const value = check(bound.value, given, attributes);
    if (!bound.parameter) return { value };
    // The handler declares the list as sent, so its items are found in that.
    const sent = heldChecks(list, namespace, { trimmed: input.in === "header" }).attributes;
    // An exploded label or matrix list is one route value, whose count is made of its items once
    // they are read, which the check of the value does.
    const exploded = input.in === "path" && input.explode;
    const counted = exploded ? own.filter((attribute) => !attribute.includes(".ItemCount(")) : own;
    const declared = [...counted.map((attribute) => sentItems(input, attribute)), ...sent];
    return { parameter: { ...bound.parameter, attributes: declared }, value };
  }

  /** An item count as it is made of a list the handler declares, before it is read. */
  function sentItems(input: ParameterModel, attribute: string): string {
    const exploded = input.in === "query" && input.explode;
    const omittable = input.optional || input.default !== undefined;
    const separator = input.encoding?.name ? delimiters[input.encoding.name] : undefined;
    const properties = [
      ...(!exploded && input.encoding?.name === "rfc7231" ? ["Dates = true"] : []),
      ...(!exploded && separator && separator !== ","
        ? [`Separator = ${charLiteral(separator)}`]
        : []),
      // An empty list cannot be written, so none sent is none given.
      ...(exploded && omittable ? ["OmittedWhenEmpty = true"] : []),
    ];
    return attribute
      .replace(".ItemCount(", ".SentItemCount(")
      .replace(/\)$/, `${properties.map((property) => `, ${property}`).join("")})`);
  }

  /** Checks a value where it is used, naming it as ASP.NET Core names a handler's parameter. */
  function check(value: string, given: { name: string; type: string }, attributes: string[]) {
    const name = stringLiteral(given.name.replace(/^@/, ""));
    // The type is written, as a value that may be left out has none of its own.
    const list = attributes.map(construct).join(", ");
    return `${parameters}.Check<${given.type}>(${value}, ${name}, ${list})`;
  }

  /**
   * The names the API keys of an operation have in the query, which are no part of an exploded
   * record or model. A model that has a property of that name reads it all the same.
   */
  function queryKeys(operation: OperationModel, input: ParameterModel): string[] {
    const type = bare(input.type);
    const target = type.kind === "named" ? model.types.get(type.id) : undefined;
    const own =
      target?.kind === "model" ? target.properties.map((property) => property.wireName) : [];
    return (queryKeysOf.get(operation) ?? []).filter(
      (name) => !own.some((other) => other.toLowerCase() === name.toLowerCase()),
    );
  }

  /** Reads every input of an operation, naming the handler's own parameters apart from them. */
  return function bind(
    named: OperationName,
    service: string,
    signature: { type: string; name: string }[],
    writes: boolean,
  ): Binding {
    const { operation } = named;
    const taken = new Set(signature.map((parameter) => parameter.name));
    const free = (wanted: string) => {
      let name = wanted;
      for (let number = 2; taken.has(name); number++) name = `${wanted}${number}`;
      taken.add(name);
      return name;
    };
    const serviceName = controllers ? "" : free("service");
    const context = controllers ? "this.HttpContext" : free("httpContext");
    const found: Binding = {
      parameters: [],
      values: [],
      accepts: [],
      checks: new Map(),
      handChecks: [],
      checksName: free("checks"),
      context,
      result: free("result"),
      found: free("found"),
    };
    // The response may need the context too.
    let usesContext = writes;

    // Whether form or XML bodies are turned into JSON, which changes the content type.
    const converts =
      operation.body?.kind === "single" &&
      operation.body.contentTypes.some((t) => isForm(t) || isXml(t));

    // Each of these would read every name of the query, so no two can tell theirs apart.
    const spread = operation.parameters.filter((input) => {
      const type = bare(input.type);
      return input.in === "query" && input.explode && (type.kind === "record" || isModel(type));
    });

    operation.parameters.forEach((input, index) => {
      if (spread.length > 1 && spread.includes(input)) {
        refuse("more than one exploded query record or model in an operation", input.source);
        return;
      }
      const held =
        converts && input.in === "header" && input.wireName.toLowerCase() === "content-type"
          ? `global::${rootNamespace}.Requests.BodyFormats.SentType(${context}.Request)`
          : undefined;
      // So a content type is kept from the request as it came.
      const read = bindParameter(input, named.parameters[index], context, held, [
        ...operation.parameters
          .filter((other) => other.in === "query" && other !== input)
          .map((other) => other.wireName),
        ...literalQuery(operation.uriTemplate),
        ...queryKeys(operation, input),
      ]);
      if (!read) return;
      const bound = constrain(input, read, {
        name: named.parameters[index],
        type: signature[index].type,
      });
      if (bound.parameter) found.parameters.push(bound.parameter);
      else usesContext = true;
      const namespace = `global::${rootNamespace}.Validation`;
      // What the document says of the parameter itself.
      const checks = validationAttributes(
        input.constraints ?? {},
        holds(model, input.type),
        namespace,
      );
      if (checks.length) found.checks.set(index, checks.map(construct));
      const within = heldChecks(sendable(input.heldConstraints), namespace).attributes;
      if (!bound.parameter && checks.length + within.length > 0) {
        found.handChecks.push({ value: bound.value, waits: false });
      }
      found.values.push(bound.value);
    });

    const { body } = operation;
    if (body?.kind === "file") {
      usesContext = true;
      found.bodyType = streamType;
      // Any type is taken where the spec allows any.
      const typed = !body.contentTypes.includes("*/*");
      found.values.push(readFile(rootNamespace, `${context}.Request`, body.optional, typed));
      if (typed) found.accepts = body.contentTypes;
    } else if (body?.kind === "stream") {
      if (body.protocol !== "jsonl") {
        refuse("stream of events sent by a client", operation.source);
      } else {
        // The lines are read as the service asks for them, and not before.
        usesContext = true;
        const sequence = signature[operation.parameters.length].type;
        const item = sequence.replace(
          /^global::System\.Collections\.Generic\.IAsyncEnumerable<(.*)>$/,
          "$1",
        );
        const options = valueOptions(model, rootNamespace, body.element!, item, body.encoded);
        found.bodyType = "typeof(string)";
        const read = body.element!.kind === "nullable" ? "ReadNullableAsync" : "ReadAsync";
        found.values.push(
          `global::${rootNamespace}.Streams.JsonLines.${read}<${item}>(${context}.Request, ${options}, ${named.cancellation})`,
        );
        found.accepts = body.contentTypes;
      }
    } else if (body?.kind === "multipart" && named.parts) {
      // The parts are read from the form of the request, by a reader written with their record.
      usesContext = true;
      const parts = `${service.replace(/\.[^.]+$/, "")}.${named.parts.type.name}`;
      found.bodyType = `typeof(${parts})`;
      found.values.push(
        `await ${parts.replace(/[^.]+$/, named.parts.reader)}.ReadAsync(${context}.Request, ${named.cancellation})`,
      );
      found.accepts = body.contentTypes;
    } else if (body) {
      const name = named.body!;
      const type = signature[operation.parameters.length].type;
      const reference = body.kind !== "single" || isReference(model, body.type);
      const wrapper = encodedBody(model, rootNamespace, body, type);
      const encoding =
        body.kind === "single" && body.encoded && canEncode(body.encoded)
          ? body.encoded.encoding
          : undefined;
      found.bodyType = `typeof(${wrapper ?? (reference ? type.replace(/\?$/, "") : type)})`;
      const kind = body.kind === "single" ? holds(model, body.type) : "other";
      const namespace = `global::${rootNamespace}.Validation`;
      const within = heldChecks(body.heldConstraints ?? [], namespace);
      const attributes = [
        ...validationAttributes(body.constraints ?? {}, kind, namespace),
        ...within.attributes,
        ...(body.kind === "single" ? modelsWithin(model, body.type, namespace) : []),
      ];
      for (const constraint of [
        ...uncheckedConstraints(body.constraints ?? {}, kind),
        ...within.unchecked,
      ]) {
        reportDiagnostic(program, {
          code: "constraint-not-checked",
          format: { name: constraint },
          target: operation.source,
        });
      }
      const types = body.contentTypes;
      const held = type.replace(/\?$/, "");
      // Form and XML bodies of anything but plain text and bytes are turned into JSON.
      const bytes = body.kind === "single" && isBytes(model, body.type);
      const convert =
        body.kind === "single" &&
        types.every((t) => isJson(t) || isForm(t) || isXml(t)) &&
        !types.every(isJson) &&
        (types.some((t) => isJson(t) || isForm(t)) || (held !== "string" && !bytes));
      if (body.kind === "single" && (convert || types.every(isJson))) {
        if (convert) {
          const merge = types.some((t) => t.includes("merge-patch"));
          const read = merge
            ? { problem: "merge patch sent as form or XML too" }
            : shapes.of(body.type, types, encoding);
          if ("problem" in read) refuse(read.problem, operation.source);
          else {
            found.converted = { shape: read.shape, types: types.filter((t) => !isJson(t)) };
            found.accepts = types;
          }
        }
        // An encoded body is bound in the type that reads the encoding, whose value the
        // constraints look at.
        const optional = body.optional || type.endsWith("?");
        found.parameters.push({
          source: "body",
          type: !wrapper ? type : optional ? nullable(wrapper) : wrapper,
          name,
          ...(attributes.length && { attributes }),
        });
        const value = !wrapper ? name : `${name}${optional ? "?" : ""}.Value`;
        // A model checks its own numbers; those the body holds outside one are checked here.
        const float = body.kind === "single" && holdsFloat(model, body.type);
        found.values.push(float ? `${parameters}.Finite(${value})` : value);
      } else {
        // ASP.NET Core reads only JSON, so text and bytes are read by hand.
        const text = body.contentTypes.every((t) => t.toLowerCase().startsWith("text/"));
        // Encoded bytes are text, where other bytes are read as they are. So is a list of
        // `uint8` sent as neither JSON nor XML, which has no list to hold its numbers.
        const raw = held === "byte[]" && !encoding && (bytes || !types.some(isXml));
        const method = raw ? "Bytes" : text || held === "string" ? "Text" : undefined;
        if (body.kind !== "single" || !method || body.contentTypes.some(isJson)) {
          refuse(`body sent as ${body.contentTypes.join(", ")}`, operation.source);
        } else {
          usesContext = true;
          const cancellation = named.cancellation;
          const sent = `await ${parameters}.${method}(${context}.Request, ${body.optional}, ${cancellation})`;
          const checked = (value: string) => {
            if (!attributes.length) return value;
            const read = check(value, { name, type }, attributes);
            found.handChecks.push({ value: read, waits: true });
            return read;
          };
          if (method === "Bytes" || held === "string") {
            found.values.push(checked(sent));
          } else {
            // Other values sent as text are read as parameters are.
            const parsed = reader(body.type, encoding, name, operation.source);
            if (parsed) {
              const text = free("text");
              const read = parsed.read(text);
              found.values.push(
                checked(
                  body.optional
                    ? `${sent} is { } ${text} ? ${read} : null`
                    : `${parameters}.With(${sent}, ${text} => ${read})`,
                ),
              );
            }
          }
          found.accepts = body.contentTypes.filter((type) => !type.includes("*"));
        }
      }
    }

    if (!controllers) {
      found.parameters.push({ source: "service", type: service, name: serviceName });
    }
    if (usesContext && !controllers) {
      found.parameters.push({
        source: "context",
        type: "global::Microsoft.AspNetCore.Http.HttpContext",
        name: context,
      });
    }
    found.parameters.push({
      source: "cancellation",
      type: "global::System.Threading.CancellationToken",
      name: named.cancellation,
    });
    found.values.push(named.cancellation);
    return found;
  };
}
