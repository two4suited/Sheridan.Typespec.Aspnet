// Unions that ASP.NET Core cannot describe, as they hold themselves.
import type { ApiModel, TypeRef, UnionDeclaration } from "../../model/types.js";
import { shapeOf } from "./choices.js";

/** The types a reference leads to directly. */
function named(ref: TypeRef): string[] {
  switch (ref.kind) {
    case "named":
      return [ref.id];
    case "nullable":
      return named(ref.type);
    case "array":
      return named(ref.element);
    case "record":
      return named(ref.value);
    case "tuple":
      return ref.elements.flatMap(named);
    default:
      return [];
  }
}

/**
 * The C# unions that hold themselves, through any models, lists and dictionaries between. The schema
 * ASP.NET Core makes of one never ends, so a request for the document fails. A model that holds
 * itself, and a `@discriminated` union, are described otherwise and are not of these.
 */
export function recursiveUnions(model: ApiModel): UnionDeclaration[] {
  const next = (id: string): string[] => {
    const type = model.types.get(id);
    if (type?.kind === "union") return type.variants.flatMap(({ type }) => named(type));
    if (type?.kind !== "model") return [];
    const derived = type.discriminator
      ? [...model.types.values()].flatMap((other) =>
          other.kind === "model" && other.base === id ? [other.id] : [],
        )
      : [];
    return [
      ...type.properties.flatMap((property) => named(property.type)),
      ...(type.additionalProperties ? named(type.additionalProperties) : []),
      ...(type.base ? [type.base] : []),
      ...derived,
    ];
  };
  return [...model.types.values()].filter((type): type is UnionDeclaration => {
    if (type.kind !== "union" || type.discriminator) return false;
    if (shapeOf(type, type.name ?? "")?.kind !== "union") return false;
    const seen = new Set<string>();
    const queue = next(type.id);
    for (const id of queue) {
      if (id === type.id) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push(...next(id));
    }
    return false;
  });
}
