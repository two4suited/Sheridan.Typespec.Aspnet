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
import { mapScalar } from "./scalars.js";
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
        if (type.kind !== "model") return unsupported(`${type.kind}, not generated yet`);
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
      default:
        return unsupported(ref.kind === "enumMember" ? "enum, not generated yet" : ref.kind);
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

  function propertyLines(declaration: ModelDeclaration, property: PropertyModel): string[] {
    const type = typeOf(property.type, property, property.encoding);
    if (!type) return [];

    let initial =
      property.type.kind === "literal"
        ? literal(property.type.text ?? property.type.value, type.scalar)
        : undefined;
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
    const required = !property.optional && property.type.kind !== "literal";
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

  const mergePatch = model.services
    .flatMap((service) => service.groups)
    .flatMap((group) => group.operations)
    .filter((operation) => operation.body?.contentTypes.includes("application/merge-patch+json"));
  for (const operation of mergePatch) {
    reportDiagnostic(program, {
      code: "unsupported-type",
      format: { kind: "merge-patch bodies, not generated yet" },
      target: operation.source,
    });
  }

  return models.map((declaration) => {
    const name = names.types.get(declaration.id)!;
    const bases_ = ancestors(declaration);
    const fromBase = new Set(bases_.flatMap((base) => base.properties.map((p) => p.name)));
    if (declaration.discriminator) {
      refuse("discriminated models, not generated yet", declaration);
    }
    for (const property of declaration.properties.filter((p) => fromBase.has(p.name))) {
      refuse("a property redeclared by a derived model", property);
    }
    const members = declaration.properties
      .filter((property) => !fromBase.has(property.name))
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

    const base = declaration.base ? names.types.get(declaration.base) : undefined;
    const lines = [
      ...docComment(declaration.doc),
      ...(declaration.deprecated
        ? [`[global::System.Obsolete(${stringLiteral(declaration.deprecated)})]`]
        : []),
      `public ${bases.has(declaration.id) ? "" : "sealed "}record ${name.name}${
        base ? ` : global::${base.namespace}.${base.name}` : ""
      }`,
      "{",
      members.map((member) => member.join("\n")).join("\n\n"),
      "}",
    ];
    return {
      path: name.file,
      content: csharpFile(name.namespace, lines.filter((line) => line !== "").join("\n")),
    };
  });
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
