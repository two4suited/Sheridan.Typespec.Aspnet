// How the models of a spec derive from one another, and name themselves when discriminated.
import type { ApiModel, ModelDeclaration } from "../../model/types.js";

export function lineage(model: ApiModel) {
  const models = [...model.types.values()].filter((type) => type.kind === "model");
  /** A model's bases, nearest first. */
  function ancestors(declaration: ModelDeclaration): ModelDeclaration[] {
    const found: ModelDeclaration[] = [];
    for (let id = declaration.base; id;) {
      const base = model.types.get(id) as ModelDeclaration;
      found.push(base);
      id = base.base;
    }
    return found;
  }
  return {
    ancestors,
    /** Every model deriving from one, at any depth. */
    descendants: (declaration: ModelDeclaration) =>
      models.filter((type) => ancestors(type).includes(declaration)),
    /** The `@discriminator` model of a model's hierarchy, when it is in one. */
    root: (declaration: ModelDeclaration) =>
      [declaration, ...ancestors(declaration)].find((type) => type.discriminator),
  };
}

/** The value a model gives its hierarchy's discriminator, when it gives one. */
export function discriminatorValue(
  model: ApiModel,
  declaration: ModelDeclaration,
  property: string,
): string | undefined {
  const ref = declaration.properties.find((p) => p.name === property)?.type;
  if (ref?.kind === "literal") return String(ref.value);
  if (ref?.kind !== "enumMember") return undefined;
  const of = model.types.get(ref.enum);
  const member = of?.kind === "enum" ? of.members.find((m) => m.name === ref.member) : undefined;
  return member && String(member.value);
}
