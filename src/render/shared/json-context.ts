import type {
  ApiModel,
  BodyModel,
  ParameterModel,
  TypeDeclaration,
  TypeRef,
} from "../../model/types.js";
import type { Names } from "../../naming/names.js";
import type { ResolvedOptions } from "../../options.js";
import { encodedBody, eventData } from "./encoded-bodies.js";
import { mapScalar, systemTypes } from "./scalars.js";
import { csharpFile } from "./writer.js";
import type { TypeText } from "./services.js";

/** C# types that hold a value, so that `T?` is a type of its own and `typeof` can name it. */
const valueTypes = new Set([
  "bool",
  "sbyte",
  "short",
  "int",
  "long",
  "byte",
  "ushort",
  "uint",
  "ulong",
  "decimal",
  "double",
  "float",
  "global::System.DateOnly",
  "global::System.TimeOnly",
  "global::System.DateTimeOffset",
  "global::System.TimeSpan",
]);

/**
 * The serializer context of Native AOT: the types the generated code reads and writes as JSON.
 * Native AOT cannot find how a type is written by reflection, and System.Text.Json leaves out a
 * type that only a converter reaches, so every type of the model is named here, with the lists and
 * dictionaries of them that bodies, properties and parameters hold.
 */
export function renderJsonContext(
  model: ApiModel,
  names: Names,
  typeOf: TypeText,
  options: Pick<ResolvedOptions, "rootNamespace" | "collectionType">,
): string | undefined {
  const found = new Set<string>();
  const valued = new Set<string>();

  /** The C# text of a type, or undefined when nothing is written for it. Adds what it finds. */
  function visit(ref: TypeRef): string | undefined {
    switch (ref.kind) {
      case "scalar": {
        const mapped = mapScalar(ref.name)?.type;
        if (!mapped) return undefined;
        const text = systemTypes.has(mapped) ? `global::System.${mapped}` : mapped;
        found.add(text);
        return text;
      }
      case "named": {
        const type = model.types.get(ref.id)!;
        if (type.kind === "scalar") {
          return type.builtin ? visit({ kind: "scalar", name: type.builtin }) : undefined;
        }
        const name = names.types.get(ref.id)!;
        const text = `global::${name.namespace}.${name.name}`;
        found.add(text);
        if (type.kind !== "model") valued.add(text);
        return text;
      }
      case "enumMember": {
        const name = names.types.get(ref.enum)!;
        const text = `global::${name.namespace}.${name.name}`;
        found.add(text);
        valued.add(text);
        return text;
      }
      case "literal":
        return visit({
          kind: "scalar",
          name:
            typeof ref.value === "string"
              ? "string"
              : typeof ref.value === "boolean"
                ? "boolean"
                : ref.text !== undefined || Number.isInteger(ref.value)
                  ? "int64"
                  : "float64",
        });
      case "nullable": {
        const inner = visit(ref.type);
        // A reference type's `?` is only a note, which `typeof` does not take.
        if (inner && (valueTypes.has(inner) || valued.has(inner))) {
          // `T?` is a type of its own, which the generator would name by itself.
          found.add(`${inner}?`);
          return `${inner}?`;
        }
        return inner;
      }
      case "array": {
        const item = visit(ref.element);
        if (!item) return undefined;
        const array = `${item}[]`;
        found.add(array);
        if (options.collectionType === "enumerable") {
          // As the models and signatures write a list, so a dictionary or a list in a list agrees.
          const enumerable = `global::System.Collections.Generic.IEnumerable<${item}>`;
          found.add(enumerable);
          return enumerable;
        }
        return array;
      }
      case "record": {
        const value = visit(ref.value);
        if (!value) return undefined;
        const text = `global::System.Collections.Generic.Dictionary<string, ${value}>`;
        found.add(text);
        return text;
      }
      case "unknown": {
        // Listed so that the lists and dictionaries of it get names of their own.
        const text = "global::System.Text.Json.JsonElement";
        found.add(text);
        valued.add(text);
        return text;
      }
      default:
        return undefined;
    }
  }

  /** A type that may be left out is `T?`, which for a value type is a type of its own. */
  const maybe = (ref: TypeRef, optional: boolean) => {
    const text = visit(ref);
    if (optional && text && (valueTypes.has(text) || valued.has(text))) found.add(`${text}?`);
  };
  const parameter = (item: ParameterModel) => maybe(item.type, item.optional);
  /** A body, and the type that holds it when its values are encoded. */
  const body = (item: BodyModel) => {
    // The values of a stream are written one by one, each with its own type information.
    if (item.kind === "stream") {
      if (item.element) visit(item.element);
      for (const event of item.events ?? []) {
        if (!event.type) continue;
        visit(event.type);
        // The document describes the data with a type of its own where it holds bytes.
        const held = eventData(model, options.rootNamespace, event, item.source, typeOf);
        if (held) found.add(held);
      }
      return;
    }
    if (item.kind === "multipart") {
      // The record of the parts holds each as a property, a repeated one in a list of its own.
      // The generator would name these by their simple names, so two could get one name.
      for (const part of item.parts) {
        if (part.body.kind !== "single") continue;
        const text = visit(part.body.type);
        if (!text) continue;
        if (part.multi) found.add(`${text.replace(/\?$/, "")}[]`);
        else maybe(part.body.type, part.optional);
      }
      return;
    }
    if (item.kind !== "single") return;
    let declared = visit(item.type);
    if (!declared) return;
    // A list is declared as `IEnumerable` with that option, which the signature of a service uses.
    if (options.collectionType === "enumerable" && declared.endsWith("[]")) {
      declared = `global::System.Collections.Generic.IEnumerable<${declared.slice(0, -2)}>`;
    }
    const held = encodedBody(model, options.rootNamespace, item, declared);
    if (held) found.add(held);
  };
  for (const type of model.types.values()) {
    if (type.kind === "model") {
      for (const property of type.properties) {
        maybe(property.type, property.optional);
        if (type.patch) {
          // A merge-patch property is held as `Optional<T>`, or `OptionalNullable<T>` when it can
          // be cleared. The generator reaches that type and names it after the simple names of its
          // arguments, so two patches of types of one name would clash unless it is listed here.
          const held = visit(property.type);
          if (held) {
            const wrapper = property.type.kind === "nullable" ? "OptionalNullable" : "Optional";
            found.add(`global::${options.rootNamespace}.Serialization.${wrapper}<${held}>`);
          }
        }
      }
      if (type.additionalProperties) visit(type.additionalProperties);
      // A model is written even when nothing names it, as a case of a hierarchy.
      visit({ kind: "named", id: type.id });
    } else if (type.kind === "union") {
      for (const variant of type.variants) visit(variant.type);
      visit({ kind: "named", id: type.id });
    } else if (type.kind === "enum") {
      visit({ kind: "named", id: type.id });
    }
  }
  for (const service of model.services) {
    for (const group of service.groups) {
      for (const operation of group.operations) {
        operation.parameters.forEach(parameter);
        if (operation.body) body(operation.body);
        for (const response of operation.responses) {
          for (const content of response.contents) {
            if (content.body) body(content.body);
            content.headers.forEach(parameter);
          }
        }
      }
    }
  }

  // A context that names no type is not built, and nothing is read or written as JSON.
  // The parts of a multipart body are described in the document, from their properties.
  for (const service of names.services) {
    for (const { parts } of service.operations) {
      if (parts) found.add(`global::${service.namespace}.${parts.type.name}`);
    }
  }
  if (found.size === 0) return undefined;
  const sorted = [...found].sort();
  // Names the context has itself, which a type of the spec must not take.
  const used = new Set(["Default", "Options", "GetTypeInfo", "GeneratedSerializerOptions"]);
  /** A built-in type or one of System, which the generator names itself and is sure of. */
  const builtIn = (text: string) =>
    !/[<>[\]?,]/.test(text) && (!text.includes("::") || text.startsWith("global::System."));
  const attribute = "global::System.Text.Json.Serialization.JsonSerializable";
  const lines = [
    "/// <summary>",
    "/// How each type is read and written as JSON, known when the project is built, as Native AOT",
    '/// needs. It is put first in the options by <see cref="JsonSetup.Configure"/>.',
    "/// </summary>",
    ...sorted.map((text) => {
      // The generator names a type by its name alone, so two with one name, as two versions of a
      // type or two namespaces may have, or one named `Default` or `Options`, would clash. Each
      // type of the spec is named by its namespace too.
      if (builtIn(text)) return `[${attribute}(typeof(${text}))]`;
      const base = text
        .replace(/^global::/, "")
        .replaceAll("[]", "Array")
        .replaceAll("?", "Nullable")
        .replace(/[^A-Za-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
      const capital = base.charAt(0).toUpperCase() + base.slice(1);
      let name = capital;
      for (let number = 2; used.has(name); number++) name = `${capital}${number}`;
      used.add(name);
      return `[${attribute}(typeof(${text}), TypeInfoPropertyName = "${name}")]`;
    }),
    "internal sealed partial class GeneratedJsonContext : global::System.Text.Json.Serialization.JsonSerializerContext",
    "{",
    "}",
  ];
  return csharpFile(`${options.rootNamespace}.Serialization`, lines.join("\n"));
}

/**
 * Keeps the properties of every model for the checks of what lists, dictionaries and unions hold,
 * which read them by reflection, so that Native AOT does not leave them out.
 */
export function renderModelsKept(
  model: ApiModel,
  names: Names,
  options: Pick<ResolvedOptions, "rootNamespace">,
): string {
  const keep = "global::System.Diagnostics.CodeAnalysis";
  /** True when the model has a property of its own or through its bases. */
  const holdsProperties = (type: TypeDeclaration | undefined): boolean =>
    type?.kind === "model" &&
    (type.properties.length > 0 ||
      (type.base !== undefined && holdsProperties(model.types.get(type.base))));
  const lines = [...model.types.values()]
    // The trimmer reports a type that has none to keep.
    .filter((type) => type.kind === "model" && holdsProperties(type))
    .map((type) => names.types.get(type.id)!)
    .map(
      (name) =>
        `    [${keep}.DynamicDependency(${keep}.DynamicallyAccessedMemberTypes.PublicProperties, typeof(global::${name.namespace}.${name.name}))]`,
    )
    .sort();
  const body = [
    "/// <summary>Keeps the properties of the models, which a check reads by reflection.</summary>",
    "internal static class ModelsKept",
    "{",
    ...lines,
    "    internal static void Keep()",
    "    {",
    "    }",
    "}",
  ];
  return csharpFile(`${options.rootNamespace}.Validation`, body.join("\n"));
}
