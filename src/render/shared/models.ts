import type { ModelProperty, Program } from "@typespec/compiler";
import { reportDiagnostic } from "../../lib.js";
import type {
  ApiModel,
  EncodingModel,
  ModelDeclaration,
  PropertyModel,
  TypeRef,
} from "../../model/types.js";
import type { Names } from "../../naming/names.js";
import type { ResolvedOptions } from "../../options.js";
import { pascalCase } from "../../naming/identifiers.js";
import { memberFor, renderChoice, shapeOf, type ChoiceContext } from "./choices.js";
import { mapScalar } from "./scalars.js";
import { uncheckedConstraints, validationAttributes } from "./validation.js";
import { csharpFile, docComment, stringLiteral } from "./writer.js";

export interface RenderedFile {
  path: string;
  content: string;
}

interface CSharpType {
  text: string;
  /** Attributes the property needs, without brackets. */
  attributes: string[];
  /** The built-in scalar the type holds directly, for writing default values. */
  scalar?: string;
}

// Short names used by the mapping, written in full so no generated type can hide them.
const systemTypes = new Set(["DateOnly", "DateTimeOffset", "TimeOnly", "TimeSpan", "Uri"]);
const json = "global::System.Text.Json";
const collections = "global::System.Collections.Generic";

/** Renders one file for every model. Anything that cannot be generated is reported. */
export function renderModels(
  program: Program,
  model: ApiModel,
  names: Names,
  options: Pick<ResolvedOptions, "rootNamespace" | "collectionType">,
): RenderedFile[] {
  const converters = `global::${options.rootNamespace}.Serialization`;
  const models = [...model.types.values()].filter((type) => type.kind === "model");
  const bases = new Set(models.map((type) => type.base));

  /** The C# type of a reference, or undefined after reporting why there is none. */
  function typeOf(
    ref: TypeRef,
    property: PropertyModel,
    encoding: EncodingModel | undefined,
  ): CSharpType | undefined {
    const unsupported = (kind: string) => {
      reportDiagnostic(program, {
        code: "unsupported-type",
        format: { kind },
        target: property.source,
      });
      return undefined;
    };
    switch (ref.kind) {
      case "scalar":
        return scalar(ref.name, property, encoding);
      case "unknown":
        return { text: `${json}.JsonElement`, attributes: [] };
      case "literal": {
        // A number too large to hold exactly is typed by what it is, or refused.
        if (ref.text !== undefined && numberLiteral(ref.text, "int64") === undefined) {
          return unsupported(`number literal ${ref.text}`);
        }
        const kind = typeof ref.value;
        if (kind === "string") return { text: "string", attributes: [], scalar: "string" };
        if (kind === "boolean") return { text: "bool", attributes: [], scalar: "boolean" };
        const whole = ref.text !== undefined || Number.isInteger(ref.value);
        return {
          text: whole ? "long" : "double",
          attributes: [],
          scalar: whole ? "int64" : "float64",
        };
      }
      case "named": {
        const type = model.types.get(ref.id)!;
        if (type.kind === "scalar") {
          return type.builtin
            ? scalar(type.builtin, property, encoding)
            : unsupported(`scalar "${type.name}" that derives from no built-in`);
        }
        const name = names.types.get(ref.id)!;
        return { text: `global::${name.namespace}.${name.name}`, attributes: [] };
      }
      case "nullable": {
        const inner = typeOf(ref.type, property, encoding);
        return inner && { ...inner, text: nullable(inner.text) };
      }
      case "array": {
        const item = typeOf(ref.element, property, encoding);
        if (!item) return undefined;
        const enumerable = options.collectionType === "enumerable";
        const text = enumerable ? `${collections}.IEnumerable<${item.text}>` : `${item.text}[]`;
        // A converter attribute applies to the whole property, so wrap it for the items.
        const attributes = item.attributes.map((attribute) => {
          const converter = /^JsonConverter\(typeof\((.+)\)\)$/.exec(attribute)?.[1];
          if (!converter) return attribute;
          if (item.text.endsWith("?") || ref.element.kind === "array") return undefined;
          const wrapper = enumerable ? "EnumerableItemsConverter" : "ArrayItemsConverter";
          return `JsonConverter(typeof(${converters}.${wrapper}<${item.text}, ${converter}>))`;
        });
        if (attributes.includes(undefined)) {
          return unsupportedEncoding(property, "nested or nullable array items");
        }
        return { text, attributes: attributes as string[] };
      }
      case "record": {
        const value = typeOf(ref.value, property, encoding);
        if (!value) return undefined;
        if (value.attributes.some((attribute) => attribute.startsWith("JsonConverter"))) {
          // Only an explicit encoding matters; default date and duration formats fall back.
          if (encoding) return unsupportedEncoding(property, "dictionary values");
          return unsupported("dictionary of dates or durations");
        }
        return {
          text: `${collections}.Dictionary<string, ${value.text}>`,
          attributes: value.attributes,
        };
      }
      case "enumMember": {
        const name = names.types.get(ref.enum)!;
        return { text: `global::${name.namespace}.${name.name}`, attributes: [] };
      }
      default:
        return unsupported(ref.kind);
    }
  }

  function unsupportedEncoding(property: PropertyModel, what: string): undefined {
    reportDiagnostic(program, {
      code: "unsupported-encoding",
      format: { what },
      target: property.source,
    });
    return undefined;
  }

  function scalar(
    builtin: string,
    property: PropertyModel,
    encoding: EncodingModel | undefined,
  ): CSharpType | undefined {
    const mapped = mapScalar(builtin, encoding);
    if (!mapped) {
      return unsupportedEncoding(
        property,
        encoding ? `${builtin} as ${encoding.name ?? ""} ${encoding.wireType}` : builtin,
      );
    }
    return {
      text: systemTypes.has(mapped.type) ? `global::System.${mapped.type}` : mapped.type,
      attributes: mapped.attributes.map((attribute) =>
        attribute
          .replace(/^JsonConverter\(typeof\((\w+)\)\)$/, `JsonConverter(typeof(${converters}.$1))`)
          .replace(/JsonNumberHandling\./g, `${json}.Serialization.JsonNumberHandling.`),
      ),
      scalar: builtin,
    };
  }

  /** A merge-patch property records whether it was sent, apart from its value. */
  function patchLines(
    declaration: ModelDeclaration,
    property: PropertyModel,
    type: CSharpType,
  ): string[] {
    if (type.attributes.some((a) => !a.startsWith("JsonConverter("))) {
      unsupportedEncoding(property, "numbers as text in a merge-patch body");
      return [];
    }
    const clearable = property.type.kind === "nullable";
    const wrapper = `${converters}.${clearable ? "OptionalNullable" : "Optional"}`;
    const attributes = type.attributes.map((attribute) => {
      const converter = /^JsonConverter\(typeof\((.+)\)\)$/.exec(attribute)![1];
      const value = type.text.replace(/\?$/, "");
      // Clearable values need a different converter for reference types than for value types.
      const reference =
        value.endsWith("]") ||
        value.includes(".IEnumerable<") ||
        ["string", "global::System.Uri"].includes(value);
      const kind = clearable && reference ? `${wrapper}Reference` : wrapper;
      return `JsonConverter(typeof(${kind}Converter<${value}, ${converter}>))`;
    });
    return [
      ...docComment(property.doc, "    "),
      `    [${json}.Serialization.JsonPropertyName(${stringLiteral(property.wireName)})]`,
      `    [${json}.Serialization.JsonIgnore(Condition = ${json}.Serialization.JsonIgnoreCondition.WhenWritingDefault)]`,
      ...attributes.map((attribute) => `    [${json}.Serialization.${attribute}]`),
      ...checks(property, false),
      `    public ${wrapper}<${type.text}> ${names.members.get(declaration.id)!.get(property.name)!} { get; init; }`,
    ];
  }

  /** What a property holds, for deciding which constraints apply. */
  function holds(ref: TypeRef): "string" | "number" | "array" | "other" {
    if (ref.kind === "nullable") return holds(ref.type);
    if (ref.kind === "array") return "array";
    let name = ref.kind === "scalar" ? ref.name : undefined;
    if (ref.kind === "named") {
      const type = model.types.get(ref.id)!;
      if (type.kind === "scalar") name = type.builtin;
    }
    const mapped = name === undefined ? undefined : mapScalar(name)?.type;
    if (mapped === "string") return "string";
    return mapped && /^(s?byte|u?short|u?int|u?long|float|double|decimal)$/.test(mapped)
      ? "number"
      : "other";
  }

  function checks(property: PropertyModel, required: boolean): string[] {
    const namespace = `global::${options.rootNamespace}.Validation`;
    const found = validationAttributes(property.constraints ?? {}, holds(property.type), namespace);
    for (const name of uncheckedConstraints(property.constraints ?? {}, holds(property.type))) {
      reportDiagnostic(program, {
        code: "constraint-not-checked",
        format: { name },
        target: property.source,
      });
    }
    // JSON can still send null for a reference that C# says is never null.
    const kind = holds(property.type);
    const target = property.type.kind === "named" ? model.types.get(property.type.id) : undefined;
    const reference =
      kind === "string" ||
      kind === "array" ||
      property.type.kind === "record" ||
      target?.kind === "model";
    if (required && reference) {
      found.unshift(
        "global::System.ComponentModel.DataAnnotations.Required(AllowEmptyStrings = true)",
      );
    }
    return found.map((attribute) => `    [${attribute}]`);
  }

  function propertyLines(declaration: ModelDeclaration, property: PropertyModel): string[] {
    const type = typeOf(property.type, property, property.encoding);
    if (!type) return [];
    if (declaration.patch) return patchLines(declaration, property, type);

    /** The enum member for a value of an enum or open set, as C#. */
    const memberOf = (id: string, value: unknown) => {
      const name = names.types.get(id);
      const member = name && memberFor(shapeOf(model.types.get(id)!, name.name), value);
      return member && `global::${name.namespace}.${name.name}.${member}`;
    };
    const held = property.type.kind === "nullable" ? property.type.type : property.type;
    let only: string | undefined;
    if (property.type.kind === "enumMember") {
      const type = model.types.get(property.type.enum);
      const member = property.type.member;
      const value =
        type?.kind === "enum" ? type.members.find((m) => m.name === member)?.value : undefined;
      only = memberOf(property.type.enum, value);
    }
    let initial =
      only ??
      (property.default !== undefined && held.kind === "named"
        ? memberOf(held.id, property.default)
        : undefined);
    initial ??=
      property.type.kind === "literal"
        ? literal(property.type.text ?? property.type.value, type.scalar)
        : undefined;
    const constant = property.type.kind === "literal" || property.type.kind === "enumMember";
    // The model's serialized default loses large numbers, so numbers are read from their text.
    const source = (property.source as ModelProperty).defaultValue;
    const written =
      source?.valueKind === "NumericValue" ? source.value.toString() : property.default;
    if (written !== undefined && !initial) {
      initial = literal(written, type.scalar);
      if (initial === undefined) {
        reportDiagnostic(program, {
          code: "default-not-applied",
          format: { name: property.name },
          target: property.source,
        });
      }
    }
    // A value that is always known need not be supplied; otherwise a required one must be.
    const required = !property.optional && !constant;
    const useInitial = initial !== undefined && !required;
    const text = property.optional && !useInitial ? nullable(type.text) : type.text;

    return [
      ...docComment(property.doc, "    "),
      // C# does not allow a required member to be marked obsolete.
      ...(property.deprecated
        ? required
          ? [`    // Deprecated: ${property.deprecated.replace(/\s+/g, " ")}`]
          : [`    [global::System.Obsolete(${stringLiteral(property.deprecated)})]`]
        : []),
      // An optional property with no value is left out rather than written as null.
      ...(property.optional && !useInitial
        ? [
            `    [${json}.Serialization.JsonIgnore(Condition = ${json}.Serialization.JsonIgnoreCondition.WhenWritingNull)]`,
          ]
        : []),
      `    [${json}.Serialization.JsonPropertyName(${stringLiteral(property.wireName)})]`,
      ...type.attributes.map((attribute) => `    [${json}.Serialization.${attribute}]`),
      ...checks(property, required),
      `    public ${required ? "required " : ""}${text} ${names.members
        .get(declaration.id)!
        .get(property.name)!} { get; init; }${useInitial ? ` = ${initial};` : ""}`,
    ];
  }

  /** A model's bases, nearest first. */
  function ancestors(declaration: ModelDeclaration): ModelDeclaration[] {
    const found: ModelDeclaration[] = [];
    for (let id = declaration.base; id; id = found.at(-1)!.base) {
      found.push(model.types.get(id) as ModelDeclaration);
    }
    return found;
  }

  function refuse(what: string, target: ModelDeclaration | PropertyModel): void {
    reportDiagnostic(program, {
      code: "unsupported-type",
      format: { kind: what },
      target: target.source,
    });
  }

  const choiceContext: ChoiceContext = {
    program,
    model,
    names,
    rootNamespace: options.rootNamespace,
    caseOf(ref) {
      if (ref.kind === "scalar") {
        const mapped = mapScalar(ref.name);
        if (!mapped || mapped.attributes.length) return undefined;
        const kind =
          mapped.type === "bool"
            ? "boolean"
            : /^(string|byte\[\]|Uri|DateOnly|TimeOnly)$/.test(mapped.type)
              ? "string"
              : "number";
        const type = systemTypes.has(mapped.type) ? `global::System.${mapped.type}` : mapped.type;
        return { type, kind };
      }
      if (ref.kind === "array") {
        const item = choiceContext.caseOf(ref.element);
        return item && { type: `${item.type}[]`, kind: "array" };
      }
      if (ref.kind !== "named") return undefined;
      const type = model.types.get(ref.id)!;
      if (type.kind === "scalar") {
        return type.builtin
          ? choiceContext.caseOf({ kind: "scalar", name: type.builtin })
          : undefined;
      }
      const name = names.types.get(ref.id)!;
      const text = `global::${name.namespace}.${name.name}`;
      if (type.kind === "model") return { type: text, kind: "object", model: type };
      const shape = shapeOf(type, name.name);
      if (!shape || shape.kind === "union") return undefined;
      return { type: text, kind: shape.kind === "enum" && shape.numeric ? "number" : "string" };
    },
  };
  const choiceFiles = [...model.types.values()]
    .filter((type) => type.kind === "enum" || type.kind === "union")
    .flatMap((type) => renderChoice(choiceContext, type) ?? []);

  /** For a model in a discriminated hierarchy: its discriminator and the models it may be. */
  function polymorphism(declaration: ModelDeclaration) {
    const root = [declaration, ...ancestors(declaration)].find((type) => type.discriminator);
    if (!root) return undefined;
    const property = root.discriminator!;
    const valueOf = (type: ModelDeclaration): string | undefined => {
      const ref = type.properties.find((p) => p.name === property)?.type;
      if (ref?.kind === "literal") return String(ref.value);
      if (ref?.kind !== "enumMember") return undefined;
      const of = model.types.get(ref.enum);
      const member =
        of?.kind === "enum" ? of.members.find((m) => m.name === ref.member) : undefined;
      return member && String(member.value);
    };
    const within = models.filter(
      (type) => type === declaration || ancestors(type).includes(declaration),
    );
    const listed = within.flatMap((type) => {
      const value = type === root ? undefined : valueOf(type);
      return value === undefined ? [] : [{ type, value }];
    });
    if (within.some((type) => type !== root && !bases.has(type.id) && !valueOf(type))) {
      refuse("a discriminated model without a discriminator value", declaration);
    }
    return { root, property, listed, value: valueOf(declaration) };
  }

  const modelFiles = models.map((declaration) => {
    const name = names.types.get(declaration.id)!;
    const bases_ = ancestors(declaration);
    const fromBase = new Set(bases_.flatMap((base) => base.properties.map((p) => p.name)));
    const poly = polymorphism(declaration);
    for (const property of declaration.properties.filter(
      (p) => fromBase.has(p.name) && p.name !== poly?.property,
    )) {
      refuse("a property redeclared by a derived model", property);
    }
    const members = declaration.properties
      // The discriminator is written by the serializer, not as an ordinary property.
      .filter((property) => !fromBase.has(property.name) && property.name !== poly?.property)
      .map((property) => propertyLines(declaration, property))
      .filter((lines) => lines.length > 0);

    const extra = declaration.additionalProperties;
    if (extra && extra.kind !== "unknown") {
      reportDiagnostic(program, {
        code: "unsupported-type",
        format: { kind: "additional properties of a specific type" },
        target: declaration.source,
      });
    } else if (extra && !bases_.some((base) => base.additionalProperties)) {
      // A derived model uses its base's dictionary, if there is one. The naming engine keeps
      // this name free of other properties.
      const property =
        name.name === "AdditionalProperties"
          ? "AdditionalPropertiesValues"
          : "AdditionalProperties";
      members.push([
        `    [${json}.Serialization.JsonExtensionData]`,
        `    public ${collections}.Dictionary<string, ${json}.JsonElement>? ${property} { get; set; }`,
      ]);
    }

    if (poly) {
      // The root may leave the discriminator to its derived models; name it from the spec then.
      const taken = names.members.get(poly.root.id)!;
      let member = taken.get(poly.property);
      if (!member) {
        member = pascalCase(poly.property);
        const used = new Set(
          models
            .filter((type) => type === poly.root || ancestors(type).includes(poly.root))
            .flatMap((type) =>
              [...names.members.get(type.id)!]
                .filter(([from]) => from !== poly.property)
                .map(([, to]) => to),
            ),
        );
        while (used.has(member) || member === name.name) member += "Discriminator";
      }
      const ignore = `    [${json}.Serialization.JsonIgnore]`;
      if (poly.root === declaration) {
        members.unshift([ignore, `    public abstract string ${member} { get; }`]);
      } else if (poly.value !== undefined) {
        members.unshift([
          ignore,
          `    public override string ${member} => ${stringLiteral(poly.value)};`,
        ]);
      }
    }
    const base = declaration.base ? names.types.get(declaration.base) : undefined;
    const lines = [
      ...docComment(declaration.doc),
      ...(declaration.deprecated
        ? [`[global::System.Obsolete(${stringLiteral(declaration.deprecated)})]`]
        : []),
      ...(poly?.listed.length
        ? [
            `[${json}.Serialization.JsonPolymorphic(TypeDiscriminatorPropertyName = ${stringLiteral(poly.property)})]`,
            ...poly.listed.map(
              ({ type, value }) =>
                `[${json}.Serialization.JsonDerivedType(typeof(global::${names.types.get(type.id)!.namespace}.${names.types.get(type.id)!.name}), ${stringLiteral(value)})]`,
            ),
          ]
        : []),
      // Records in a discriminated hierarchy cannot be sealed, so that they can name themselves.
      `public ${
        // A level with no value of its own cannot be created.
        poly?.root === declaration ||
        (poly && poly.value === undefined && bases.has(declaration.id))
          ? "abstract "
          : bases.has(declaration.id) || poly
            ? ""
            : "sealed "
      }record ${name.name}${base ? ` : global::${base.namespace}.${base.name}` : ""}`,
      "{",
      members.map((member) => member.join("\n")).join("\n\n"),
      "}",
    ];
    return {
      path: name.file,
      content: csharpFile(name.namespace, lines.filter((line) => line !== "").join("\n")),
    };
  });
  return [...modelFiles, ...choiceFiles];
}

function nullable(type: string): string {
  return type.endsWith("?") ? type : `${type}?`;
}

/** A C# literal for a default value, when one can be written for the type. */
function literal(value: unknown, scalar: string | undefined): string | undefined {
  if (value === null) return "null";
  if (typeof value === "string") {
    if (scalar === "string") return stringLiteral(value);
    // Numbers arrive as their text, so that large ones stay exact.
    return scalar && /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(value)
      ? numberLiteral(value, scalar)
      : undefined;
  }
  if (typeof value === "boolean") return scalar === "boolean" ? String(value) : undefined;
  return typeof value === "number" && scalar ? numberLiteral(String(value), scalar) : undefined;
}

const wholeRanges: Record<string, [bigint, bigint, string]> = {
  sbyte: [-(2n ** 7n), 2n ** 7n - 1n, ""],
  short: [-(2n ** 15n), 2n ** 15n - 1n, ""],
  int: [-(2n ** 31n), 2n ** 31n - 1n, ""],
  long: [-(2n ** 63n), 2n ** 63n - 1n, "L"],
  byte: [0n, 2n ** 8n - 1n, ""],
  ushort: [0n, 2n ** 16n - 1n, ""],
  uint: [0n, 2n ** 32n - 1n, "U"],
  ulong: [0n, 2n ** 64n - 1n, "UL"],
};

// The largest magnitudes C# accepts in a literal of each type.
const limits: Record<string, [number, string]> = {
  float: [3.4028234e38, "F"],
  double: [Number.MAX_VALUE, "D"],
  decimal: [7.9e28, "M"],
};

/** A C# literal for a number written in decimal, when it fits the scalar. */
function numberLiteral(text: string, scalar: string): string | undefined {
  const mapped = mapScalar(scalar)?.type;
  if (!mapped) return undefined;
  if (Object.hasOwn(wholeRanges, mapped)) {
    if (!/^-?\d+$/.test(text)) return undefined;
    const [low, high, suffix] = wholeRanges[mapped];
    const value = BigInt(text);
    return value >= low && value <= high ? `${text}${mapped === "long" ? "" : suffix}` : undefined;
  }
  if (!Object.hasOwn(limits, mapped)) return undefined;
  const [limit, suffix] = limits[mapped];
  const value = Number(text);
  return Number.isFinite(value) && Math.abs(value) <= limit ? `${text}${suffix}` : undefined;
}
