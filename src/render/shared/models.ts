import type { Program } from "@typespec/compiler";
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
        const kind = typeof ref.value;
        if (kind === "string") return { text: "string", attributes: [], scalar: "string" };
        if (kind === "boolean") return { text: "bool", attributes: [], scalar: "boolean" };
        const whole = Number.isInteger(ref.value);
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
      property.type.kind === "literal" ? literal(property.type.value, type.scalar) : undefined;
    if (property.default !== undefined && !initial) {
      initial = literal(property.default, type.scalar);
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
      ...(property.deprecated
        ? [`    [global::System.Obsolete(${stringLiteral(property.deprecated)})]`]
        : []),
      `    [${json}.Serialization.JsonPropertyName(${stringLiteral(property.wireName)})]`,
      ...type.attributes.map((attribute) => `    [${json}.Serialization.${attribute}]`),
      `    public ${required ? "required " : ""}${text} ${names.members
        .get(declaration.id)!
        .get(property.name)!} { get; init; }${useInitial ? ` = ${initial};` : ""}`,
    ];
  }

  /** Wire names declared by a model's bases, which a derived model inherits. */
  function inherited(declaration: ModelDeclaration): Set<string> {
    const found = new Set<string>();
    for (let id = declaration.base; id;) {
      const base = model.types.get(id) as ModelDeclaration;
      for (const property of base.properties) found.add(property.name);
      id = base.base;
    }
    return found;
  }

  return models.map((declaration) => {
    const name = names.types.get(declaration.id)!;
    const fromBase = inherited(declaration);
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
    } else if (extra) {
      const taken = new Set(names.members.get(declaration.id)!.values());
      let property = "AdditionalProperties";
      while (taken.has(property) || property === name.name) property += "Values";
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
    return scalar === "string" ? stringLiteral(value) : undefined;
  }
  if (typeof value === "boolean") return scalar === "boolean" ? String(value) : undefined;
  if (typeof value !== "number" || scalar === undefined) return undefined;
  const mapped = mapScalar(scalar)?.type;
  const suffix: Record<string, string> = { float: "F", double: "D", decimal: "M" };
  if (mapped && mapped in suffix) return `${value}${suffix[mapped]}`;
  const whole = ["sbyte", "short", "int", "long", "byte", "ushort", "uint", "ulong"];
  return mapped && whole.includes(mapped) && Number.isSafeInteger(value)
    ? String(value)
    : undefined;
}
