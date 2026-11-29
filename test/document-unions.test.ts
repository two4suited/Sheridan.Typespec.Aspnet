import { strictEqual } from "node:assert";
import { describe, it } from "vitest";
import { documentUnions } from "../src/render/shared/document-unions.js";

const union = (envelope: string | undefined, tags: string[]) => ({
  type: "global::A.Pet",
  name: "Pet",
  property: "kind",
  envelope,
  cases: tags.map((tag) => ({ tag, type: "global::A.Cat" })),
});

describe("the schemas of wrapped union cases", () => {
  const names = (tags: string[], types: string[] = []) =>
    documentUnions(
      [union("value", tags)],
      types.map((name) => ({ name })),
    )[0]
      .cases.map(({ schema }) => schema)
      .join(" ");

  it("are named after the union and the tag, in characters a component may have", () => {
    strictEqual(names(["cat", "big-dog", "1 odd.tag"]), "PetCat PetBigDog Pet1OddTag");
  });

  it("do not take the name of a type, or of one another", () => {
    strictEqual(names(["cat", "Cat"], ["PetCat"]), "PetCat2 PetCat3");
  });

  it("are the same in each version, whose types are apart", () => {
    const found = documentUnions(
      ["v1", "v2"].map((version) => ({ ...union("value", ["cat"]), version })),
      [{ name: "PetCat", version: "v2" }],
    );

    strictEqual(found.map(({ cases }) => cases[0].schema).join(" "), "PetCat PetCat2");
  });

  it("are not needed without an envelope", () => {
    strictEqual(documentUnions([union(undefined, ["cat"])], [])[0].cases[0].schema, undefined);
  });
});
