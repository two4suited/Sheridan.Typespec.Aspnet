import {
  type Value,
  getSourceLocation,
  type ModelProperty,
  type Program,
} from "@typespec/compiler";
import { parsed } from "./default-texts.js";
import { printMembers, type Printed } from "./print-members.js";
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
import {
  memberFor,
  renderChoice,
  shapeOf,
  type ChoiceContext,
  type DiscriminatedUnion,
} from "./choices.js";
import { discriminatorValue, lineage } from "./hierarchy.js";
import { isReference as isReferenceType } from "./references.js";
import { mapScalar, numberLiteral, systemTypes } from "./scalars.js";
import {
  heldChecks,
  holds,
  holdsFloat,
  modelsWithin,
  uncheckedConstraints,
  validationAttributes,
  withoutRemovals,
} from "./validation.js";
import { csharpFile, docComment, stringLiteral } from "./writer.js";

export interface RenderedFile {
  path: string;
  content: string;
  /** Set for the file of a `@discriminated` union. */
  union?: DiscriminatedUnion;
  /** Set for a model the spec gives a title, which the served document says. */
  title?: { type: string; title: string };
}

interface CSharpType {
  text: string;
  /** Attributes the property needs, without brackets. */
  attributes: string[];
  /** For numbers written as text: a converter that does what the attribute does, to compose. */
  textConverter?: string;
  /** The built-in scalar the type holds directly, for writing default values. */
  scalar?: string;
}

/** The delimiter class of each encoding of an array. */
const delimiters: Record<string, string> = {
  "ArrayEncoding.commaDelimited": "Comma",
  "ArrayEncoding.spaceDelimited": "Space",
  "ArrayEncoding.pipeDelimited": "Pipe",
  "ArrayEncoding.newlineDelimited": "Newline",
};

const json = "global::System.Text.Json";
const collections = "global::System.Collections.Generic";

/** One property of a record, before it is known whether it overrides or is overridden. */
interface Member {
  /** Comments and attributes. */
  head: string[];
  wireName: string;
  type: string;
  /** The converter or number handling, which decides how the value is written. */
  format: string;
  name: string;
  required: boolean;
  /** The initial value, as C#. */
  initial?: string;
  /** Set for a `@secret` value, which `ToString()` does not print. */
  secret?: boolean;
  /** The value to check is finite once the model is read, for one that can hold a float. */
  finite?: string;
}

/** Renders one file for every model. Anything that cannot be generated is reported. */
export function renderModels(
  program: Program,
  model: ApiModel,
  names: Names,
  options: Pick<ResolvedOptions, "rootNamespace" | "collectionType">,
): RenderedFile[] {
  const converters = `global::${options.rootNamespace}.Serialization`;
  const validation = `global::${options.rootNamespace}.Validation`;
  const models = [...model.types.values()].filter((type) => type.kind === "model");
  const bases = new Set(models.map((type) => type.base));
  const { ancestors } = lineage(model);

  /** The C# type of a reference, or undefined after reporting why there is none. */
  function typeOf(
    ref: TypeRef,
    property: PropertyModel,
    encoding: EncodingModel | undefined,
  ): CSharpType | undefined {
    const unsupported = (kind: string) => {
      if (!firstReport(kind, property.source)) return undefined;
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
        const delimiter = encoding?.name ? delimiters[encoding.name] : undefined;
        if (delimiter) return delimited(ref.element, property, encoding!, delimiter);
        const item = typeOf(ref.element, property, encoding);
        if (!item) return undefined;
        const enumerable = options.collectionType === "enumerable";
        const text = enumerable ? `${collections}.IEnumerable<${item.text}>` : `${item.text}[]`;
        const wrapper = enumerable ? "EnumerableItemsConverter" : "ArrayItemsConverter";
        const collection = collectionOf(item, text, wrapper);
        // .NET writes an array of bytes as base64 text, where the spec has an array of numbers.
        if (text === "byte[]" && !collection.attributes.some(converterOf)) {
          const items =
            collection.textConverter ??
            `${converters}.${wrapper}<byte, ${converters}.ByteConverter>`;
          return { ...collection, attributes: [`JsonConverter(typeof(${items}))`] };
        }
        return collection;
      }
      case "record": {
        const value = typeOf(ref.value, property, encoding);
        if (!value) return undefined;
        const text = `${collections}.Dictionary<string, ${value.text}>`;
        return collectionOf(value, text, "DictionaryValuesConverter");
      }
      case "enumMember": {
        const name = names.types.get(ref.enum)!;
        return { text: `global::${name.namespace}.${name.name}`, attributes: [] };
      }
      default:
        return unsupported(ref.kind);
    }
  }

  /**
   * A list written as one string, whose items are joined by a delimiter. Items that read and write
   * as JSON text can be: text, string enums and unions of strings.
   */
  function delimited(
    element: TypeRef,
    property: PropertyModel,
    encoding: EncodingModel,
    delimiter: string,
  ): CSharpType | undefined {
    // An item that may be null has no text to join.
    if (element.kind === "nullable") {
      return unsupportedEncoding(property, `nullable list items as ${encoding.name}`);
    }
    const item = typeOf(element, property, undefined);
    if (!item) return undefined;
    const target = element.kind === "named" ? model.types.get(element.id) : undefined;
    // Only a string-valued enum, or a union of strings, is written as text.
    const shape =
      target?.kind === "enum" || target?.kind === "union"
        ? shapeOf(target, names.types.get(target.id)!.name)
        : undefined;
    const choice = shape?.kind === "open" || (shape?.kind === "enum" && !shape.numeric);
    const text = item.scalar === "string" || choice;
    if (!text || item.attributes.length > 0) {
      return unsupportedEncoding(property, `list items as ${encoding.name}`);
    }
    const enumerable = options.collectionType === "enumerable";
    return {
      text: enumerable ? `${collections}.IEnumerable<${item.text}>` : `${item.text}[]`,
      attributes: [
        `JsonConverter(typeof(${converters}.Delimited${enumerable ? "Enumerable" : "Array"}Converter<${item.text}, ${converters}.${delimiter}Delimiter>))`,
      ],
    };
  }

  /**
   * A collection of the given items. A converter attribute applies to a whole property, so the
   * item's converter is wrapped in one for the collection.
   */
  function collectionOf(item: CSharpType, text: string, wrapper: string): CSharpType {
    const wrap = (converter: string) =>
      `${converters}.${wrapper}<${item.text}, ${valueConverter(item.text, converter)}>`;
    // The attribute for numbers as text reaches the items of one collection, and no further.
    const own =
      item.attributes.map(converterOf).find(Boolean) ??
      (isCollection(item.text) ? item.textConverter : undefined);
    return {
      text,
      attributes: own ? [`JsonConverter(typeof(${wrap(own)}))`] : item.attributes,
      ...(item.textConverter && { textConverter: wrap(item.textConverter) }),
    };
  }

  /** A converter called by another one is also given nulls, so a nullable type needs its own. */
  function valueConverter(type: string, converter: string): string {
    if (!type.endsWith("?")) return converter;
    const value = type.slice(0, -1);
    const kind = isReference(value) ? "NullableReferenceItemConverter" : "NullableItemConverter";
    return `${converters}.${kind}<${value}, ${converter}>`;
  }

  function unsupportedEncoding(property: PropertyModel, what: string): undefined {
    if (!firstReport(what, property.source)) return undefined;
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
    const asText = mapped.attributes.some((a) => a.startsWith("JsonNumberHandling"));
    return {
      ...(asText && { textConverter: `${converters}.NumberTextConverter<${mapped.type}>` }),
      text: systemTypes.has(mapped.type) ? `global::System.${mapped.type}` : mapped.type,
      attributes: mapped.attributes.map((attribute) =>
        attribute
          .replace(/^JsonConverter\(typeof\((\w+)\)\)$/, `JsonConverter(typeof(${converters}.$1))`)
          .replace(/JsonNumberHandling\./g, `${json}.Serialization.JsonNumberHandling.`),
      ),
      scalar: builtin,
    };
  }

  /** The converters that read and write a value, for use inside another converter. */
  function asConverters(type: CSharpType): string[] {
    if (type.textConverter) return [type.textConverter];
    return type.attributes.map((attribute) => converterOf(attribute)!);
  }

  /** A merge-patch property records whether it was sent, apart from its value. */
  function patchMember(
    declaration: ModelDeclaration,
    property: PropertyModel,
    type: CSharpType,
  ): Member {
    const clearable = property.type.kind === "nullable";
    const wrapper = `${converters}.${clearable ? "OptionalNullable" : "Optional"}`;
    const attributes = asConverters(type).map((converter) => {
      const value = type.text.replace(/\?$/, "");
      // Clearable values need a different converter for reference types than for value types.
      const kind = clearable && isReference(value) ? `${wrapper}Reference` : wrapper;
      return `JsonConverter(typeof(${kind}Converter<${value}, ${converter}>))`;
    });
    return {
      head: [
        ...docComment(property.doc, "    "),
        `    [${json}.Serialization.JsonPropertyName(${stringLiteral(property.wireName)})]`,
        `    [${json}.Serialization.JsonIgnore(Condition = ${json}.Serialization.JsonIgnoreCondition.WhenWritingDefault)]`,
        ...attributes.map((attribute) => `    [${json}.Serialization.${attribute}]`),
        ...checks(property, false, true),
        ...passwordAttribute(property, type),
      ],
      ...(property.secret && { secret: true }),
      ...(holdsFloat(model, property.type) && {
        finite: `${names.members.get(declaration.id)!.get(property.name)!}.Value`,
      }),
      wireName: property.wireName,
      type: `${wrapper}<${type.text}>`,
      format: attributes.join(),
      name: names.members.get(declaration.id)!.get(property.name)!,
      required: false,
    };
  }

  /** Says to the served document that a secret text is a password. */
  function passwordAttribute(property: PropertyModel, type: CSharpType): string[] {
    const annotations = "global::System.ComponentModel.DataAnnotations";
    return property.secret && /^string\??$/.test(type.text)
      ? [`    [${annotations}.DataType(${annotations}.DataType.Password)]`]
      : [];
  }

  const reported = new Map<unknown, Set<string>>();

  /** True once for each place in the spec, however many body shapes repeat it. */
  function firstReport(what: string, target: PropertyModel["source"]): boolean {
    const location = getSourceLocation(target);
    const place =
      !location || location.isSynthetic ? target : `${location.file.path}:${location.pos}`;
    const found = reported.get(place) ?? new Set<string>();
    reported.set(place, found);
    if (found.has(what)) return false;
    found.add(what);
    return true;
  }

  function reportUnchecked(names: string[], target: PropertyModel["source"]): void {
    for (const name of names) {
      if (!firstReport(name, target)) continue;
      reportDiagnostic(program, { code: "constraint-not-checked", format: { name }, target });
    }
  }

  function checks(
    property: PropertyModel,
    required: boolean,
    patch = false,
    defaulted = false,
  ): string[] {
    const found = validationAttributes(
      property.constraints ?? {},
      holds(model, property.type),
      validation,
    );
    const limits = property.heldConstraints ?? [];
    const held = heldChecks(patch ? withoutRemovals(limits) : limits, validation);
    reportUnchecked(
      [
        ...uncheckedConstraints(property.constraints ?? {}, holds(model, property.type)),
        ...held.unchecked,
      ],
      property.source,
    );
    found.push(...held.attributes, ...modelsWithin(model, property.type, validation));
    // JSON can still send null for a reference that C# says is never null. One that the spec lets be
    // null only has to be sent, which C#'s `required` asks.
    if (isReferenceType(model, property.type) && property.type.kind !== "nullable") {
      if (required) {
        found.unshift(
          "global::System.ComponentModel.DataAnnotations.Required(AllowEmptyStrings = true)",
        );
      } else if (defaulted) {
        // It may be left out, when it has its default, but not sent as null.
        found.unshift(`${validation}.NoNulls(Depth = 0)`);
      }
    }
    return found.map((attribute) => `    [${attribute}]`);
  }

  /**
   * A literal that narrows an enum or open set of a base model, such as `kind: "cat"` over
   * `kind: PetKind`, keeps the base's type, so that the override has the same C# type. The value
   * is given for a required property, which the type then holds always.
   */
  function narrowed(
    declaration: ModelDeclaration,
    property: PropertyModel,
  ): { property: PropertyModel; value?: unknown } {
    if (property.type.kind !== "literal") return { property };
    for (const base of ancestors(declaration)) {
      const inherited = base.properties.find((p) => p.name === property.name);
      if (!inherited) continue;
      const type = inherited.type.kind === "named" ? model.types.get(inherited.type.id) : undefined;
      const shape =
        inherited.type.kind === "named" && type
          ? shapeOf(type, names.types.get(inherited.type.id)!.name)
          : undefined;
      if (shape?.kind !== "enum" && shape?.kind !== "open") return { property };
      return {
        property: { ...property, type: inherited.type },
        ...(!property.optional && { value: property.type.value }),
      };
    }
    return { property };
  }

  function memberOfModel(
    declaration: ModelDeclaration,
    unnarrowed: PropertyModel,
  ): Member | undefined {
    const { property, value: narrowedValue } = narrowed(declaration, unnarrowed);
    const type = typeOf(property.type, property, property.encoding);
    if (!type) return undefined;
    if (declaration.patch) return patchMember(declaration, property, type);

    /** The enum member for a value of an enum or open set, as C#. */
    const memberOf = (id: string, value: unknown) => {
      const name = names.types.get(id);
      const member = name && memberFor(shapeOf(model.types.get(id)!, name.name), value);
      return member && `global::${name.namespace}.${name.name}.${member}`;
    };
    const held = property.type.kind === "nullable" ? property.type.type : property.type;
    let only: string | undefined;
    if (narrowedValue !== undefined && property.type.kind === "named") {
      only = memberOf(property.type.id, narrowedValue);
    }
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
    const constant =
      property.type.kind === "literal" ||
      property.type.kind === "enumMember" ||
      (narrowedValue !== undefined && only !== undefined);
    // The model's serialized default loses large numbers, so numbers are read from their text.
    const source = (property.source as ModelProperty).defaultValue;
    const written =
      source?.valueKind === "NumericValue" ? source.value.toString() : property.default;
    /**
     * A default that a plain literal cannot write: a date, a time, a duration or a list. `given`
     * is the value as the model has it, which names the members of an enum.
     */
    const composed = (
      value: Value,
      given: unknown,
      ref: TypeRef,
      encoding: EncodingModel | undefined,
    ): string | undefined => {
      if (ref.kind === "nullable") {
        return value.valueKind === "NullValue"
          ? "null"
          : composed(value, given, ref.type, encoding);
      }
      const of = typeOf(ref, property, encoding);
      if (!of) return undefined;
      switch (value.valueKind) {
        case "ArrayValue": {
          if (ref.kind !== "array") return undefined;
          // A delimited encoding says how the list is written, not its items.
          const inner = encoding?.name && delimiters[encoding.name] ? undefined : encoding;
          const element = typeOf(ref.element, property, inner);
          if (!element) return undefined;
          const items = value.values.map((item, index) =>
            composed(item, Array.isArray(given) ? given[index] : undefined, ref.element, inner),
          );
          if (items.some((item) => item === undefined)) return undefined;
          const list = items.length ? `{ ${items.join(", ")} }` : "{ }";
          return `new ${element.text}[] ${list}`;
        }
        case "ScalarValue": {
          const [argument] = value.value.args;
          if (value.value.name !== "fromISO" || argument?.valueKind !== "StringValue") {
            return undefined;
          }
          return parsed(of.scalar, argument.value);
        }
        case "EnumValue":
          return ref.kind === "named"
            ? memberOf(ref.id, value.value.value ?? value.value.name)
            : undefined;
        case "NumericValue":
          return literal(value.value.toString(), of.scalar);
        case "StringValue":
          return (
            (ref.kind === "named" ? memberOf(ref.id, given) : undefined) ??
            literal(value.value, of.scalar)
          );
        case "BooleanValue":
          return literal(value.value, of.scalar);
        default:
          return undefined;
      }
    };
    if (written !== undefined && !initial) {
      initial =
        source?.valueKind === "ScalarValue" || source?.valueKind === "ArrayValue"
          ? composed(source, property.default, property.type, property.encoding)
          : literal(written, type.scalar);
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

    return {
      head: [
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
        ...checks(property, required, false, useInitial),
        ...passwordAttribute(property, type),
      ],
      wireName: property.wireName,
      type: text,
      format: type.attributes.join(),
      name: names.members.get(declaration.id)!.get(property.name)!,
      required,
      ...(useInitial && { initial }),
      ...(property.secret && { secret: true }),
      ...(holdsFloat(model, property.type) && {
        finite: names.members.get(declaration.id)!.get(property.name)!,
      }),
    };
  }

  function refuse(what: string, target: ModelDeclaration | PropertyModel): void {
    if (!firstReport(what, target.source)) return;
    reportDiagnostic(program, {
      code: "unsupported-type",
      format: { kind: what },
      target: target.source,
    });
  }

  /** The names of the types of the spec, which an interface of ours cannot take. */
  const taken = new Set([...names.types.values()].map((n) => `${n.namespace}.${n.name}`));
  /** The interfaces that have the values of additional properties checked, by model. */
  const checkedInterfaces = new Map<ModelDeclaration, { name: string; lines: string[] }>();

  function interfaceName(namespace: string, model: string): string {
    const wanted = `I${model}AdditionalValues`;
    let name = wanted;
    for (let number = 2; taken.has(`${namespace}.${name}`); number++) name = `${wanted}${number}`;
    taken.add(`${namespace}.${name}`);
    return name;
  }

  /** The members that hold the properties a model does not name. */
  function additionalProperties(
    declaration: ModelDeclaration,
    typeName: string,
    ref: TypeRef,
  ): string[][] {
    const property = additionalPropertiesName(typeName);
    const extensionData = `    [${json}.Serialization.JsonExtensionData]`;
    const elements = `${collections}.Dictionary<string, ${json}.JsonElement>`;
    if (ref.kind === "unknown") {
      // Its name is never written, but must not be that of a property the spec declares.
      const unused = `    [${json}.Serialization.JsonPropertyName("__${property}")]`;
      return [[extensionData, unused, `    public ${elements}? ${property} { get; set; }`]];
    }
    if (declaration.patch) {
      refuse("typed additional properties in a merge-patch body", declaration);
      return [];
    }
    const held = heldChecks(declaration.additionalConstraints ?? [], validation);
    reportUnchecked(held.unchecked, declaration.source);
    const source = { name: property, source: declaration.source } as PropertyModel;
    const type = typeOf(ref, source, declaration.additionalEncoding);
    if (!type) return [];
    const converter = asConverters(type).at(0);
    const options = converter
      ? `${converters}.AdditionalJson.With<${valueConverter(type.text, converter)}>.Options`
      : `${converters}.AdditionalJson.Options`;
    const values = `${collections}.Dictionary<string, ${type.text}>`;
    const nulls = type.text.endsWith("?") ? ", allowNull: true" : "";
    const checked = [
      ...held.attributes,
      ...modelsWithin(model, { kind: "record", value: ref }, validation),
    ].map((attribute) => `    [${attribute}]`);
    const adapter = `${converters}.AdditionalValues<${type.text}>`;
    // ASP.NET Core's validation skips a property JSON ignores, so an interface declares it again.
    // It learns of an interface from an endpoint taking it, and runs it for a model it knows,
    // which one with nothing else to check is not.
    const explicit: string[][] = [];
    if (checked.length > 0) {
      const { namespace } = names.types.get(declaration.id)!;
      const name = interfaceName(namespace, typeName);
      checkedInterfaces.set(declaration, {
        name,
        lines: [
          "",
          `/// <summary>Has the values of <see cref="${typeName}.${property}"/> checked.</summary>`,
          "[global::System.ComponentModel.EditorBrowsable(global::System.ComponentModel.EditorBrowsableState.Never)]",
          `public interface ${name}`,
          "{",
          ...checked,
          `    ${values} ${property} { get; }`,
          "",
          "    // Never called: it tells AddValidation() of this interface.",
          "    internal static void DescribeToValidation(",
          "        global::Microsoft.AspNetCore.Routing.IEndpointRouteBuilder routes) =>",
          "        global::Microsoft.AspNetCore.Builder.EndpointRouteBuilderExtensions.MapPost(",
          `            routes, "", (${name} body) => { });`,
          "}",
        ],
      });
      explicit.push([`    ${values} ${name}.${property} => ${property};`]);
    }
    return [
      [
        `    private ${adapter} __additional = new(new(), ${options}${nulls});`,
        "",
        `    [${json}.Serialization.JsonIgnore]`,
        ...checked,
        `    public ${values} ${property}`,
        "    {",
        "        get => __additional.Values;",
        `        init => __additional = new(value, ${options}${nulls});`,
        "    }",
      ],
      [
        "    /// <summary>The same values as JSON, for the serializer.</summary>",
        "    [global::System.ComponentModel.EditorBrowsable(global::System.ComponentModel.EditorBrowsableState.Never)]",
        extensionData,
        ...(checked.length > 0 ? [`    [${validation}.KnownToValidation()]`] : []),
        `    public global::System.Collections.Generic.IDictionary<string, ${json}.JsonElement> __AdditionalJson`,
        "    {",
        "        get => __additional;",
        `        set => __additional = (${adapter})value;`,
        "    }",
      ],
      ...explicit,
    ];
  }

  const choiceContext: ChoiceContext = {
    program,
    model,
    names,
    rootNamespace: options.rootNamespace,
    caseOf(ref) {
      if (ref.kind === "literal") {
        if (typeof ref.value === "string") return { type: "string", kind: "string" };
        if (typeof ref.value === "boolean") return { type: "bool", kind: "boolean" };
        if (!Number.isSafeInteger(ref.value)) return { type: "double", kind: "number" };
        // As the stubs write a whole literal, in a `long`.
        return { type: "long", kind: "number" };
      }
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
        // .NET writes an array of bytes as base64 text, and a union case has no converter.
        if (item?.type === "byte") return undefined;
        return item && { type: `${item.type}[]`, kind: "array", element: item };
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

  /** The models whose discriminators a model answers to, outermost first. */
  const levelsOf = (declaration: ModelDeclaration) =>
    [declaration, ...ancestors(declaration)].filter((type) => type.discriminator).reverse();
  /**
   * The discriminated models in a hierarchy with more than one discriminator. System.Text.Json
   * cannot chain its own, so these read and write through a converter.
   */
  const nestedRoots = new Set(
    models.filter(
      (type) =>
        type.discriminator &&
        (levelsOf(type).length > 1 ||
          models.some((other) => other.discriminator && ancestors(other).includes(type))),
    ),
  );
  /** True when no model from this one up to a level's root gives the value of that level. */
  const unvaluedIn = (declaration: ModelDeclaration) =>
    levelsOf(declaration)
      .filter((level) => nestedRoots.has(level) && level !== declaration)
      .some((level) => {
        const between = ancestors(declaration).slice(0, ancestors(declaration).indexOf(level));
        return ![declaration, ...between].some(
          (type) => ownValue(type, level.discriminator!) !== undefined,
        );
      });
  /** The value a model gives a discriminator itself, not through a base. */
  const ownValue = (declaration: ModelDeclaration, property: string) =>
    discriminatorValue(model, declaration, property);

  /** For a model in a discriminated hierarchy: its discriminator and the models it may be. */
  function polymorphism(declaration: ModelDeclaration) {
    if (levelsOf(declaration).some((level) => nestedRoots.has(level))) return undefined;
    const root = [declaration, ...ancestors(declaration)].find((type) => type.discriminator);
    if (!root) return undefined;
    const property = root.discriminator!;
    const valueOf = (type: ModelDeclaration) => discriminatorValue(model, type, property);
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

  // Every model's own properties, by their names in the spec.
  const built = new Map(
    models.map((declaration) => {
      const discriminator = polymorphism(declaration)?.property;
      const nested = levelsOf(declaration)
        .filter((level) => nestedRoots.has(level))
        .map((level) => level.discriminator);
      const own = new Map<string, Member>();
      // The discriminator is written by the serializer, not as an ordinary property.
      for (const property of declaration.properties) {
        if (property.name === discriminator || nested.includes(property.name)) continue;
        const member = memberOfModel(declaration, property);
        if (member) own.set(property.name, member);
      }
      return [declaration.id, own];
    }),
  );

  // A redeclared property overrides the base's, which C# allows only for the same type.
  const modifiers = new Map<Member, "virtual " | "override ">();
  // The members that override one another, by the first of them.
  const chains = new Map<Member, Member[]>();
  const firstOf = new Map<Member, Member>();
  // Furthest bases first, so that an override is settled before it is overridden.
  for (const declaration of [...models].sort((a, b) => ancestors(a).length - ancestors(b).length)) {
    for (const [name, member] of built.get(declaration.id)!) {
      const base = ancestors(declaration)
        .map((type) => built.get(type.id)!.get(name))
        .find((found) => found !== undefined);
      if (!base) continue;
      if (
        base.type !== member.type ||
        base.format !== member.format ||
        base.wireName !== member.wireName
      ) {
        refuse(
          "a property redeclared with another C# type, encoding or JSON name than in a base model",
          declaration.properties.find((property) => property.name === name)!,
        );
        continue;
      }
      if (!modifiers.has(base)) modifiers.set(base, "virtual ");
      modifiers.set(member, "override ");
      // What the base requires, the override must as well.
      if (base.required) {
        member.required = true;
        delete member.initial;
      }
      const first = firstOf.get(base) ?? base;
      firstOf.set(member, first);
      chains.set(first, [...(chains.get(first) ?? [first]), member]);
    }
  }

  // The base prints an override through its virtual property, so one secret makes all of them so.
  for (const members of chains.values()) {
    if (members.some(({ secret }) => secret)) {
      for (const member of members) member.secret = true;
    }
  }

  // An override is obsolete exactly when its base is, and a required member cannot be.
  const attribute = "    [global::System.Obsolete(";
  for (const [first, members] of chains) {
    const marked = first.head.find((line) => line.startsWith(attribute));
    const allowed = members.every((member) => !member.required);
    for (const member of members) {
      member.head = member.head.flatMap((line) => {
        if (!line.startsWith(attribute)) return [line];
        return allowed && marked ? [] : ["    // Deprecated."];
      });
      if (allowed && marked) member.head.push(marked);
    }
  }

  function memberLines(member: Member): string[] {
    const modifier = modifiers.get(member) ?? "";
    const initial = member.initial === undefined ? "" : ` = ${member.initial};`;
    return [
      ...member.head,
      `    public ${member.required ? "required " : ""}${modifier}${member.type} ${member.name} { get; init; }${initial}`,
    ];
  }

  /** The nested converter that reads a discriminated model of a hierarchy by its discriminator. */
  function discriminatorCases(root: ModelDeclaration) {
    const property = root.discriminator!;
    // The first model of each path that gives a value, which the models below it inherit.
    const listed = models.flatMap((type) => {
      const above = ancestors(type);
      if (!above.includes(root)) return [];
      const value = ownValue(type, property);
      const first = above.slice(0, above.indexOf(root)).every((between) => {
        return ownValue(between, property) === undefined;
      });
      return value === undefined || !first ? [] : [{ name: names.types.get(type.id)!, value }];
    });
    const duplicate = listed.find(
      (one, index) => listed.findIndex((other) => other.value === one.value) !== index,
    );
    if (duplicate) {
      refuse(`two models of one discriminator giving the value ${duplicate.value}`, root);
    }
    return listed;
  }

  function discriminatorConverter(root: ModelDeclaration, rootName: string): string[] {
    const property = root.discriminator!;
    const listed = discriminatorCases(root);
    const quoted = stringLiteral(property);
    return [
      `    internal ${
        ancestors(root).some((base) => nestedRoots.has(base)) ? "new " : ""
      }sealed class DiscriminatorConverter : ${json}.Serialization.JsonConverter<${rootName}>`,
      "    {",
      `        public override ${rootName}? Read(ref ${json}.Utf8JsonReader reader, global::System.Type typeToConvert, ${json}.JsonSerializerOptions options)`,
      "        {",
      `            using var document = ${json}.JsonDocument.ParseValue(ref reader);`,
      "            var element = document.RootElement;",
      `            if (element.ValueKind != ${json}.JsonValueKind.Object || !element.TryGetProperty(${quoted}, out var tag) || tag.ValueKind != ${json}.JsonValueKind.String)`,
      `                throw new ${json}.JsonException("The JSON payload for ${rootName} must specify a string type discriminator ${property.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}.");`,
      "            global::System.Type type = tag.GetString() switch",
      "            {",
      ...listed.map(
        ({ name, value }) =>
          `                ${stringLiteral(value)} => typeof(global::${name.namespace}.${name.name}),`,
      ),
      `                var other => throw new ${json}.JsonException($"The type discriminator {other} is not known for ${rootName}."),`,
      "            };",
      `            return (${rootName}?)${json}.JsonSerializer.Deserialize(element, ${converters}.JsonValues.Info(options, type));`,
      "        }",
      "",
      `        public override void Write(${json}.Utf8JsonWriter writer, ${rootName} value, ${json}.JsonSerializerOptions options)`,
      `            => ${json}.JsonSerializer.Serialize(writer, value, ${converters}.JsonValues.Info(options, value.GetType()));`,
      "    }",
    ];
  }

  /** The values of a model's own properties that can hold a float. */
  function floats(declaration: ModelDeclaration): string[] {
    const found = [...built.get(declaration.id)!.values()].flatMap(({ finite }) => finite ?? []);
    const extra = declaration.additionalProperties;
    const inherited = ancestors(declaration).some((base) => base.additionalProperties);
    // Only values read as their type can be numbers too large; `unknown` keeps their text.
    if (extra && !inherited && !declaration.patch && holdsFloat(model, extra)) {
      found.push(additionalPropertiesName(names.types.get(declaration.id)!.name));
    }
    return found;
  }

  /**
   * Has NaN and infinity refused once a model is read. A derived model with floats of its own
   * implements the interface again, and checks those of its bases too.
   */
  function finiteCheck(declaration: ModelDeclaration): string[] {
    if (floats(declaration).length === 0) return [];
    const values = new Set(
      [...ancestors(declaration).reverse(), declaration].flatMap((type) => floats(type)),
    );
    const finite = `${converters}.Finite`;
    // The file lets a deprecated property be read.
    return [
      `    void ${json}.Serialization.IJsonOnDeserialized.OnDeserialized()`,
      "    {",
      ...[...values].map((value) => `        ${finite}.Require(${value});`),
      "    }",
    ];
  }

  const modelFiles = models.map((declaration) => {
    const name = names.types.get(declaration.id)!;
    const bases_ = ancestors(declaration);
    const poly = polymorphism(declaration);
    const members = [...built.get(declaration.id)!.values()].map(memberLines);

    // What `ToString()` prints: the properties this record declares, not those it overrides.
    const printed: Printed[] = [...built.get(declaration.id)!.values()]
      .filter((member) => modifiers.get(member) !== "override ")
      .map(({ name, secret }) => ({ name, secret, patch: declaration.patch }));
    const extra = declaration.additionalProperties;
    const inherited = bases_.find((base) => base.additionalProperties)?.additionalProperties;
    // A derived model uses its base's dictionary, so it cannot hold something else.
    if (extra && inherited && JSON.stringify(extra) !== JSON.stringify(inherited)) {
      refuse("additional properties of another type than in a base model", declaration);
    } else if (extra && !inherited) {
      const added = additionalProperties(declaration, name.name, extra);
      members.push(...added);
      if (added.length > 0) {
        printed.push({ name: additionalPropertiesName(name.name), secret: false });
      }
    }

    /** The C# name of a discriminator, which the root may leave to its derived models. */
    const discriminatorName = (root: ModelDeclaration, property: string) => {
      const taken = names.members.get(root.id)!;
      let member = taken.get(property);
      if (!member) {
        member = pascalCase(property);
        const used = new Set(
          models
            .filter((type) => type === root || ancestors(type).includes(root))
            .flatMap((type) =>
              [...names.members.get(type.id)!]
                .filter(([from]) => from !== property)
                .map(([, to]) => to),
            ),
        );
        while (used.has(member) || member === name.name) member += "Discriminator";
      }
      return member;
    };
    if (poly) {
      const member = discriminatorName(poly.root, poly.property);
      const ignore = `    [${json}.Serialization.JsonIgnore]`;
      if (poly.root === declaration) {
        printed.unshift({ name: member, secret: false });
        members.unshift([ignore, `    public abstract string ${member} { get; }`]);
      } else if (poly.value !== undefined) {
        members.unshift([
          ignore,
          `    public override string ${member} => ${stringLiteral(poly.value)};`,
        ]);
      }
    }

    // A hierarchy with several discriminators: each level writes its own, and its converter reads.
    const levels = levelsOf(declaration).filter((level) => nestedRoots.has(level));
    const unvalued = unvaluedIn(declaration);
    for (const level of levels.reverse()) {
      const property = level.discriminator!;
      const member = discriminatorName(level, property);
      const wire = `    [${json}.Serialization.JsonPropertyName(${stringLiteral(property)})]`;
      if (level === declaration) {
        printed.unshift({ name: member, secret: false });
        members.unshift([wire, `    public abstract string ${member} { get; }`]);
        continue;
      }
      const value = ownValue(declaration, property);
      // A level between this model and the discriminator's own model may give the value.
      if (value === undefined) continue;
      members.unshift([wire, `    public override string ${member} => ${stringLiteral(value)};`]);
    }
    if (unvalued && !bases.has(declaration.id)) {
      refuse("a discriminated model without a discriminator value", declaration);
    }
    if (nestedRoots.has(declaration)) {
      members.push(discriminatorConverter(declaration, name.name));
      // ASP.NET Core's validation finds a derived model by a derived-type attribute, which the
      // converter replaces and which would break the schemas of the document.
      const described = lineage(model)
        .descendants(declaration)
        .filter((type) => !nestedRoots.has(type) && !unvaluedIn(type));
      if (described.length > 0) {
        members.push([
          "    // Never called: it tells AddValidation() of the models the converter reads.",
          `    internal static void Describe${name.name}ToValidation(`,
          "        global::Microsoft.AspNetCore.Routing.IEndpointRouteBuilder routes)",
          "    {",
          ...described.map((type) => {
            const found = names.types.get(type.id)!;
            return `        global::Microsoft.AspNetCore.Builder.EndpointRouteBuilderExtensions.MapPost(routes, "", (global::${found.namespace}.${found.name} body) => { });`;
          }),
          "    }",
        ]);
      }
    }
    const base = declaration.base ? names.types.get(declaration.base) : undefined;
    // A record prints every property, so one with a secret says itself what it prints.
    if (printed.some(({ secret }) => secret)) {
      const open = bases.has(declaration.id) || Boolean(poly) || nestedRoots.has(declaration);
      members.push(printMembers(printed, base !== undefined, open));
    }
    const finite = finiteCheck(declaration);
    if (finite.length > 0) members.push(finite);
    const checked = checkedInterfaces.get(declaration);
    const inheritsFrom = [
      ...(base ? [`global::${base.namespace}.${base.name}`] : []),
      ...(checked ? [checked.name] : []),
      ...(finite.length > 0 ? [`${json}.Serialization.IJsonOnDeserialized`] : []),
    ];
    const lines = [
      ...docComment(declaration.doc),
      ...(declaration.deprecated
        ? [`[global::System.Obsolete(${stringLiteral(declaration.deprecated)})]`]
        : []),
      ...(nestedRoots.has(declaration)
        ? [`[${json}.Serialization.JsonConverter(typeof(${name.name}.DiscriminatorConverter))]`]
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
        nestedRoots.has(declaration) ||
        unvalued ||
        (poly && poly.value === undefined && bases.has(declaration.id))
          ? "abstract "
          : bases.has(declaration.id) || poly
            ? ""
            : "sealed "
      }record ${name.name}${inheritsFrom.length ? ` : ${inheritsFrom.join(", ")}` : ""}`,
      "{",
      members.map((member) => member.join("\n")).join("\n\n"),
      "}",
    ];
    return {
      path: name.file,
      content: csharpFile(
        name.namespace,
        [...lines.filter((line) => line !== ""), ...(checked?.lines ?? [])].join("\n"),
      ),
      ...(declaration.title && {
        title: { type: `${name.namespace}.${name.name}`, title: declaration.title },
      }),
      // What the OpenAPI document says of it, as it does of a union read by its discriminator.
      ...(nestedRoots.has(declaration) && {
        union: {
          type: `global::${name.namespace}.${name.name}`,
          name: name.name,
          ...(declaration.version && { version: declaration.version.name }),
          property: declaration.discriminator!,
          cases: discriminatorCases(declaration).map(({ name: found, value }) => ({
            tag: value,
            type: `global::${found.namespace}.${found.name}`,
          })),
        },
      }),
    };
  });
  return [...modelFiles, ...choiceFiles];
}

/** The naming engine keeps this name free of other properties. */
function additionalPropertiesName(typeName: string): string {
  return typeName === "AdditionalProperties"
    ? "AdditionalPropertiesValues"
    : "AdditionalProperties";
}

/** The converter an attribute names, if it is a converter attribute. */
function converterOf(attribute: string): string | undefined {
  return /^JsonConverter\(typeof\((.+)\)\)$/.exec(attribute)?.[1];
}

/** True for the C# types with converters that are reference types. */
function isReference(type: string): boolean {
  return (
    type.endsWith("]") ||
    /^global::System\.Collections\.Generic\.(IEnumerable|Dictionary)</.test(type) ||
    ["string", "global::System.Uri"].includes(type)
  );
}

function isCollection(type: string): boolean {
  const bare = type.replace(/\?$/, "");
  return (
    bare.endsWith("[]") ||
    /^global::System\.Collections\.Generic\.(IEnumerable|Dictionary)</.test(bare)
  );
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
