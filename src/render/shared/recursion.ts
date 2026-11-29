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

/** The type a case of a union is, when the schema of the union follows it. */
function direct(ref: TypeRef): string[] {
  if (ref.kind === "nullable") return direct(ref.type);
  return ref.kind === "named" ? [ref.id] : [];
}

/**
 * The C# unions that hold themselves, through models and the lists and dictionaries those hold. The
 * schema ASP.NET Core makes of one never ends: a request for the document fails, or the process
 * stops. These end, and are not of them: a model that holds itself, a `@discriminated` union, a
 * cycle through one, through a case that is a list, through additional properties, which the
 * schema leaves out, or through a merge-patch model, whose properties it does not look into.
 */
export function recursiveUnions(model: ApiModel): UnionDeclaration[] {
  const next = (id: string): string[] => {
    const type = model.types.get(id);
    // The generated transformer describes a `@discriminated` union, and stops where it holds itself.
    if (type?.kind === "union") {
      return type.discriminator ? [] : type.variants.flatMap(({ type }) => direct(type));
    }
    if (type?.kind !== "model" || type.patch) return [];
    const derived = type.discriminator
      ? [...model.types.values()].flatMap((other) =>
          other.kind === "model" && other.base === id ? [other.id] : [],
        )
      : [];
    return [
      ...type.properties.flatMap((property) => named(property.type)),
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
