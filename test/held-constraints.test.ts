import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

const Emitter = HttpTester.emit("sheridan-typespec-aspnet");
const service = `@service namespace Demo;
  @maxLength(2) scalar Short extends string;
  @maxValue(5) scalar Small extends int32;
  model Inner { @maxLength(1) a: string; }
`;

async function emit(code: string, options?: Record<string, unknown>) {
  const tester = options ? HttpTester.emit("sheridan-typespec-aspnet", options) : Emitter;
  const [{ outputs }, diagnostics] = await tester.compileAndDiagnose(`${service} ${code}`);
  const found = diagnostics.map((d) => d.code.replace("sheridan-typespec-aspnet/", ""));
  return { outputs, found };
}

/** The attributes before a property, without the namespace of the generated ones. */
function attributes(file: string, property: string): string[] {
  const lines = file.replaceAll("global::Demo.Validation.", "").split("\n");
  const at = lines.findIndex((line) => line.includes(` ${property} {`) || line.endsWith(property));
  const found: string[] = [];
  for (let index = at - 1; lines[index]?.trim().startsWith("["); index--) {
    const text = lines[index].trim().slice(1, -1);
    if (!text.startsWith("global::")) found.unshift(text);
  }
  return found;
}

/** The depths at which a property refuses `null`. */
function depths(file: string, property: string): string[] {
  const before = file
    .split(new RegExp(` ${property} \\{`))[0]
    .split("\n    public ")
    .at(-2)!;
  return [...before.matchAll(/NoNulls\(Depth = (\d+)\)/g)].map((found) => found[1]);
}

describe("constraints on what a property holds", () => {
  it.each([
    ["Short[]", ["TextLength(0, 2, Depth = 1)", "NoNulls(Depth = 1)"]],
    [
      "Record<Short[]> | null",
      ["TextLength(0, 2, Depth = 2)", "NoNulls(Depth = 1)", "NoNulls(Depth = 2)"],
    ],
    ["Record<Small>", ['NumberRange(Maximum = "5", Depth = 1)']],
    ["(Short | int32)[]", ["TextLength(0, 2, Depth = 1)", "NoNulls(Depth = 1)"]],
    ["Short[] | int32", ["TextLength(0, 2, Depth = 1)", "NoNulls(Depth = 1)"]],
    [
      "Short | Small",
      ["TextLength(0, 2, Depth = 0)", 'NumberRange(Maximum = "5", Depth = 0, Of = typeof(int))'],
    ],
    ["Few[]", ["ItemCount(0, 2, Depth = 1)", "NoNulls(Depth = 1)", "NoNulls(Depth = 2)"]],
    ["Few | int32", ["ItemCount(0, 2, Depth = 0)", "NoNulls(Depth = 1)"]],
    ["Key[]", ["Uuid(Depth = 1)", "NoNulls(Depth = 1)"]],
    ["Word[]", ['Pattern("^a", Depth = 1)', "NoNulls(Depth = 1)"]],
    ["Host[]", ["NoNulls(Depth = 1)"]],
    ["Record<Inner>", ["NoNulls(Depth = 1)", "ModelsWithin()"]],
    ["Inner[][]", ["NoNulls(Depth = 1)", "NoNulls(Depth = 2)", "ModelsWithin()"]],
    ["Record<Inner | int32>[]", ["NoNulls(Depth = 1)", "NoNulls(Depth = 2)", "ModelsWithin()"]],
    ["Inner[]", ["NoNulls(Depth = 1)"]],
    ["Inner | int32", []],
    // Nothing is said where null is allowed, or where JSON refuses it for the C# type.
    ["(string | null)[]", []],
    ["Record<Inner | null>", ["ModelsWithin()"]],
    ["unknown[]", []],
    ["int32[]", []],
    ['("a" | "b")[]', []],
    ['("a" | string)[]', []],
    ["bytes[]", ["NoNulls(Depth = 1)"]],
    ["(string | null)[][]", ["NoNulls(Depth = 1)"]],
    ["(string | int32 | null)[]", []],
  ])("checks %s", async (type, expected) => {
    const { outputs, found } = await emit(`
      @maxItems(2) model Few is Array<string>;
      @format("uuid") scalar Key extends string;
      @pattern("^a") scalar Word extends string;
      @format("hostname") scalar Host extends string;
      model Widget { held: ${type} }
      op read(): Widget;
    `);

    expect(found).toEqual([]);
    expect(attributes(getFile(outputs, "Widget.cs"), "Held")).toEqual(expected);
  });

  it("checks the properties a model does not name", async () => {
    const { outputs, found } = await emit(`
      model Widget { id: string; ...Record<Short> }
      model Holder { id: string; ...Record<Inner> }
      op read(@body holder: Holder): Widget;
    `);

    expect(found).toEqual([]);
    expect(attributes(getFile(outputs, "Widget.cs"), "AdditionalProperties")).toContain(
      "TextLength(0, 2, Depth = 1)",
    );
    expect(attributes(getFile(outputs, "Holder.cs"), "AdditionalProperties")).toContain(
      "ModelsWithin()",
    );
  });

  it("accepts the null that removes a value from a dictionary in a merge patch", async () => {
    const { outputs } = await emit(`
      model Widget {
        named?: Record<string>;
        nested?: Record<Record<string>>;
        lists?: Record<string[]>;
        words?: string[];
        maps?: Record<string>[];
      }
      @patch op change(@body patch: MergePatchUpdate<Widget>): void;
      @route("/whole") @put op whole(@body widget: Widget): void;
    `);

    const patch = getFile(outputs, "WidgetMergePatchUpdate.cs");
    const nulls = (property: string) => depths(patch, property);
    expect(nulls("Named")).toEqual([]);
    expect(nulls("Nested")).toEqual([]);
    expect(nulls("Lists")).toEqual(["2"]);
    expect(nulls("Words")).toEqual(["1"]);
    expect(nulls("Maps")).toEqual(["1", "2"]);
    // The model itself is not a patch, and refuses them.
    expect(depths(getFile(outputs, "Widget.cs"), "Named")).toEqual(["1"]);
  });

  it("reads a list of a discriminated model in a merge patch by its discriminator", async () => {
    const { outputs, found } = await emit(`
      @discriminator("kind") model Pet { kind: string; @visibility(Lifecycle.Read) id?: string; name?: string; }
      model Cat extends Pet { kind: "cat"; lives?: int32; }
      model Dog extends Pet { kind: "dog"; good?: boolean; }
      model Kennel { pets?: Pet[]; byName?: Record<Pet[]> }
      @patch op change(@body patch: MergePatchUpdate<Kennel>): void;
    `);

    expect(found).toEqual([]);
    const base = getFile(outputs, "PetMergePatchUpdateReplaceOnly.cs");
    expect(base).toContain('JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")');
    expect(base).toContain('typeof(global::Demo.CatMergePatchUpdateReplaceOnly), "cat"');
    expect(base).toContain('typeof(global::Demo.DogMergePatchUpdateReplaceOnly), "dog"');
    // The list is replaced whole, so a case is not a patch and hides what a create hides.
    const cat = getFile(outputs, "CatMergePatchUpdateReplaceOnly.cs");
    expect(cat).toContain(
      "record CatMergePatchUpdateReplaceOnly : global::Demo.PetMergePatchUpdateReplaceOnly",
    );
    expect(cat).toContain("public int? Lives");
    expect(cat).not.toContain("OptionalNullable");
  });

  it.each([
    [
      'model Collar { size: int32; } model Dog extends Pet { kind: "dog"; collar?: Collar; }',
      "Pet[]",
    ],
    ['model Dog extends Pet { kind: "dog"; }', "Dog[]"],
  ])(
    "refuses what a list of a discriminated model in a patch cannot read: %s",
    async (code, held) => {
      const { outputs, found } = await emit(`
      @discriminator("kind") model Pet { kind: string; name?: string; }
      ${code}
      model Kennel { pets?: ${held}; }
      @patch op change(@body patch: MergePatchUpdate<Kennel>): void;
    `);

      expect(found).toContain("unsupported-type");
      expect(outputs).toEqual({});
    },
  );

  it("leaves a null that a model does not name to the JSON reader", async () => {
    const { outputs } = await emit(`
      model Widget { id: string; ...Record<string> }
      model Holder { id: string; ...Record<string[]> }
      op read(@body holder: Holder): Widget;
    `);

    expect(getFile(outputs, "Widget.cs")).not.toContain("NoNulls");
    const holder = getFile(outputs, "Holder.cs");
    expect(holder).toContain("NoNulls(Depth = 2)");
    expect(holder).not.toContain("NoNulls(Depth = 1)");
  });

  it("checks the properties of a merge patch", async () => {
    const { outputs, found } = await emit(`
      model Widget { tags?: Short[]; named?: Record<Inner> }
      @patch op change(@body patch: MergePatchUpdate<Widget>): void;
    `);

    expect(found).toEqual([]);
    const written = getFile(outputs, "WidgetMergePatchUpdate.cs");
    expect(written).toContain("Validation.TextLength(0, 2, Depth = 1)");
    expect(written).toContain("Validation.ModelsWithin()");
  });

  it.each([
    ["@maxLength(2) scalar Link extends url; model Widget { held: Link[] }", 1],
    ['@pattern("[^]") scalar Odd extends string; model Widget { held: Record<Odd> }', 1],
    ['@format("uuid") scalar Link extends url; model Widget { held: Link[] }', 1],
    // Nothing tells the lists of the cases apart.
    [
      `@maxItems(1) model Few is Array<string>; model Many is Array<int32>;
       @discriminated union Either { few: Few, many: Many } model Widget { held: Either }`,
      1,
    ],
  ])("still warns about %s", async (code, count) => {
    const { found } = await emit(`${code} op read(): Widget;`);

    expect(found.filter((code) => code === "constraint-not-checked")).toHaveLength(count);
  });
});

describe("types that hold themselves", () => {
  const nested = "union Nested { s: Short, list: Nested[] }";

  it.each([
    "model Widget { held: Nested }",
    "model Widget { held: Record<Nested> }",
    "model Widget { held: Nested[][] }",
    "model Widget { id: string; ...Record<Nested> }",
  ])("ends, refusing and warning of %s", async (widget) => {
    const { found } = await emit(`${nested} ${widget} op read(@body widget: Widget): void;`);

    expect(found).toContain("unsupported-type");
    expect(found).toContain("constraint-not-checked");
  });

  it("ends for a body that is a list of one", async () => {
    const { found } = await emit(`${nested} op read(@body nested: Nested[]): void;`);

    // The refusal comes before bodies are read for their constraints.
    expect(found).toEqual(["unsupported-type"]);
  });

  it.each([
    [
      "holding itself and the next",
      (next: string, own: string) => `self: ${own}[], next: ${next}[]`,
    ],
    ["with two ways to the next", (next: string) => `a: ${next}[], b: ${next}[]`],
  ])("ends soon for a long chain of unions, each %s", async (_, cases) => {
    const unions = Array.from({ length: 40 }, (_, index) => {
      const inner = index < 39 ? cases(`U${index + 1}`, `U${index}`) : "";
      return `union U${index} { s: Short, ${inner} }`;
    }).join("\n");

    const { found } = await emit(
      `${unions} model Widget { held: U0 } op read(@body widget: Widget): void;`,
    );

    // A union holding a list of unions cannot be generated.
    expect(found).toContain("unsupported-type");
  });

  it("warns of the limits of a list that holds itself", async () => {
    const { found } = await emit(`
      @maxItems(2) model Lists is Array<Inside>;
      union Inside { lists: Lists, count: int32 }
      model Widget { held: Lists }
      op read(@body widget: Widget): void;
    `);

    expect(found).toContain("constraint-not-checked");
  });
});

describe("numbers of two types in a discriminated union", () => {
  it("keeps each as the type of its case, whose limits are checked", async () => {
    const { outputs } = await emit(`
      scalar Large extends int64;
      @discriminated union Amount { small: Small, large: Large }
      model Widget { amount: Amount }
      op read(): Widget;
    `);

    expect(getFile(outputs, "Amount.cs")).toContain('"small" => (global::Demo.Amount)Case<int>(');
  });
});

describe("constraints on what a request holds", () => {
  it.each([
    ["minimal", "PartsEndpoints.cs"],
    ["controllers", "PartsController.cs"],
  ])("declares them on the parameters of the %s style", async (style, file) => {
    const { outputs, found } = await emit(
      `interface Parts {
        @route("/a") read(
          @query a?: Short[],
          @query(#{ explode: true }) b?: Small[],
          @header("x-c") c?: Small[],
          @cookie d?: Short[],
        ): void;
        @route("/b") @post send(@body items: Short[]): void;
        @route("/c") @post named(@body named: Record<Inner>): void;
      }`,
      { style },
    );

    expect(found).toEqual([]);
    const written = getFile(outputs, file).replaceAll("global::Demo.Validation.", "");
    expect(written).toContain("TextLength(0, 2, Depth = 1, Sent = true)] string? a");
    expect(written).toContain(
      'NumberRange(Maximum = "5", Depth = 1, Of = typeof(int), Sent = true)] int[] b',
    );
    expect(written).toContain(
      'NumberRange(Maximum = "5", Depth = 1, Of = typeof(int), Sent = true, Trimmed = true)] string? c',
    );
    // A cookie is checked once read, with the values ASP.NET Core does not bind.
    expect(written).toContain("new TextLengthAttribute(0, 2) { Depth = 1 }");
    expect(written).toContain("Checks");
    expect(written).toContain("TextLength(0, 2, Depth = 1)] [NoNulls(Depth = 1)] string[] items");
    // A parameter cannot carry null.
    expect(written).not.toContain("NoNulls(Depth = 1, Sent");
    expect(written).not.toContain("new NoNullsAttribute");
    expect(written).toMatch(/ModelsWithin\(\)\] [^\n]*Dictionary<string, [^\n]*> named/);
  });

  it("leaves constraints on what a value holds out of what the document says of it", async () => {
    const { outputs } = await emit(
      "interface Parts { read(@query a?: Short[]): void; @post send(@body items: Short[]): void; }",
    );

    expect(getFile(outputs, "Documentation/OpenApi.cs")).toContain(
      "ConstraintAttribute { Depth: >= 0 }",
    );
    expect(getFile(outputs, "PartsEndpoints.cs")).not.toContain("Metadata(new TextLength");
  });
});
