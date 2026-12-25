import { expectDiagnostics } from "@typespec/compiler/testing";
import { describe, expect, it } from "vitest";
import { dotNetPattern } from "../dist/src/render/shared/validation.js";
import { stringLiteral } from "../dist/src/render/shared/writer.js";
import { EmitterTester, HttpTester } from "./tester.js";
import { emit, getFile } from "./utils.js";

const Emitter = HttpTester.emit("sheridan-typespec-aspnet");
const service = "@service namespace Demo;";

describe("model files", () => {
  it("writes a model", async () => {
    const { outputs } = await Emitter.compile(`${service}
      /** A widget. */
      model Widget { id: string; size?: int32 = 2; made: utcDateTime; }
      op read(): Widget;
    `);

    await expect(getFile(outputs, "Widget.cs")).toMatchFileSnapshot("snapshots/Widget.cs");
  });

  it("writes a discriminated model that none derives from as a model holding it", async () => {
    const { outputs } = await Emitter.compile(`${service}
      @discriminator("kind") model Fish { kind: string; size: int32; }
      op read(): Fish;
    `);

    const model = getFile(outputs, "Fish.cs");
    expect(model).toContain("public sealed record Fish");
    expect(model).toContain("public required string Kind");
    expect(model).not.toContain("JsonPolymorphic");
  });

  it("writes a union of literals and types as one of the types of its values", async () => {
    const { outputs } = await Emitter.compile(`${service}
      union U { "a", 2, 3.3, true }
      union Floats { 1.25, 2.375 }
      model Widget { u: U; f: Floats; }
      op read(): Widget;
    `);

    const union = getFile(outputs, "U.cs");
    expect(union).toContain("public union U(string, long, double, bool);");
    // A whole number that fits is the whole case; any other number is the fractional one.
    expect(union).toContain("reader.TryGetInt64(out _) ? typeof(long) : typeof(double)");
    expect(getFile(outputs, "Floats.cs")).toContain("public union Floats(double);");
  });

  it("tells models that nothing marks apart by shape, the one with most properties first", async () => {
    const { outputs } = await Emitter.compile(`${service}
      model A { x?: string; }
      model B { x?: string; y?: string; }
      union U { A, B }
      model Widget { u: U; }
      op read(): Widget;
    `);

    const union = getFile(outputs, "U.cs");
    expect(union).toContain(
      'Fits(document.RootElement, new string[] {  }, new string[] { "x", "y" }, false)) return typeof(global::Demo.B)',
    );
    expect(union.indexOf("typeof(global::Demo.B)")).toBeLessThan(
      union.indexOf("typeof(global::Demo.A)"),
    );
    // Reading each case to see whether it fits would take time that doubles with each level.
    expect(union).not.toContain("JsonSerializer.Deserialize");
  });

  it("takes every property of a model with additional properties, and of a hierarchy", async () => {
    const { outputs } = await Emitter.compile(`${service}
      model A { ...Record<string>; x?: string; }
      @discriminator("k") model F { k: string; y?: string; }
      model G extends F { k: "g"; }
      union U { A, F }
      model Widget { u: U; }
      op read(): Widget;
    `);

    const union = getFile(outputs, "U.cs");
    expect(union).toContain("true)) return typeof(global::Demo.A)");
    expect(union).toContain("true)) return typeof(global::Demo.F)");
  });

  it("writes a whole-number literal before or after its own type as one case", async () => {
    const { outputs } = await Emitter.compile(`${service}
      union Before { 2, int64, string }
      union After { string, int64, 2 }
      model Widget { b: Before; a: After; }
      op read(): Widget;
    `);

    expect(getFile(outputs, "Before.cs")).toContain("public union Before(long, string);");
    expect(getFile(outputs, "After.cs")).toContain("public union After(string, long);");
  });

  it("tells a whole number from a fractional one between scalars", async () => {
    const { outputs } = await Emitter.compile(`${service}
      union U { string, float32, int32 }
      model Widget { u: U; }
      op read(): Widget;
    `);

    const union = getFile(outputs, "U.cs");
    expect(union).toContain("reader.TryGetInt32(out _) ? typeof(int) : typeof(float)");
    expect(union).toContain("JsonTokenType.String");
  });

  it("writes a union's subtype cases before their bases", async () => {
    const { outputs } = await Emitter.compile(`${service}
      model Base { id: string; }
      model Other { note: string; }
      model Middle extends Base { size: int32; }
      model Leaf extends Middle { made: utcDateTime; }
      @discriminated union Pet {
        base: Base, other: Other, middle: Middle, bases: Base[], leaf: Leaf, middles: Middle[],
      }
      op read(): Pet;
    `);

    const written = [...getFile(outputs, "Pet.cs").matchAll(/case global::Demo\.(\S+) case\d+:/g)];
    expect(written.map((found) => found[1])).toEqual([
      "Leaf",
      "Middle",
      "Base",
      "Other",
      "Middle[]",
      "Base[]",
    ]);
  });

  it("counts no template as a model deriving from one", async () => {
    const { outputs } = await Emitter.compile(`${service}
      @discriminator("kind") model Fish { kind: string; }
      model Odd<T> extends Fish { value: T; }
      op read(): Fish;
    `);

    expect(getFile(outputs, "Fish.cs")).toContain("public sealed record Fish");
  });

  it("treats one whose base declares the property as a model holding it", async () => {
    const { outputs } = await Emitter.compile(`${service}
      model Animal { kind: string; }
      @discriminator("kind") model Fish extends Animal { size: int32; }
      op read(): Fish;
    `);

    const model = getFile(outputs, "Fish.cs");
    expect(model).toContain("record Fish : global::Demo.Animal");
    expect(model).not.toContain("Kind");
  });

  it("shapes a hierarchy by the models of each version", async () => {
    const outputs = await emit(`
      import "@typespec/http";
      import "@typespec/versioning";
      using Http;
      using Versioning;
      @service @versioned(Versions) namespace Demo;
      enum Versions { v1, v2 }
      @discriminator("kind") model Fish { kind: string; }
      @added(Versions.v2) model Salmon extends Fish { kind: "salmon"; }
      @route("/{version}") op read(@path version: Versions): Fish;
    `);

    expect(getFile(outputs, "V1/Fish.cs")).toContain("public sealed record Fish");
    expect(getFile(outputs, "V2/Fish.cs")).toContain("public abstract record Fish");
  });

  it("names the schemas of a union's cases alike in each version", async () => {
    const outputs = await emit(`
      import "@typespec/http";
      import "@typespec/versioning";
      using Http;
      using Versioning;
      @service @versioned(Versions) namespace Demo;
      enum Versions { v1, v2 }
      model Cat { lives: int32; }
      @discriminated union Pet { cat: Cat }
      @route("/{version}") op read(@path version: Versions): Pet;
    `);

    const document = getFile(outputs, "Documentation/OpenApi.cs");
    expect(document.match(/"PetCat\d*"/g)).toEqual(['"PetCat"', '"PetCat"']);
  });

  it("reads and writes a hierarchy of two discriminators through converters", async () => {
    const { outputs } = await Emitter.compile(`${service}
      @discriminator("kind") model Fish { age: int32; }
      @discriminator("sharktype") model Shark extends Fish { kind: "shark"; sharktype: string; }
      model Salmon extends Fish { kind: "salmon"; partner?: Fish; }
      model SawShark extends Shark { sharktype: "saw"; }
      model GoblinShark extends Shark { sharktype: "goblin"; }
      op read(): Fish;
    `);

    const fish = getFile(outputs, "Fish.cs");
    expect(fish).toContain("JsonConverter(typeof(Fish.DiscriminatorConverter))");
    expect(fish).toContain("public abstract string Kind { get; }");
    expect(fish).toContain('"shark" => typeof(global::Demo.Shark)');
    expect(fish).not.toContain("JsonPolymorphic");
    const shark = getFile(outputs, "Shark.cs");
    expect(shark).toContain("public abstract record Shark");
    expect(shark).toContain('public override string Kind => "shark";');
    expect(shark).toContain("public abstract string Sharktype { get; }");
    expect(shark).toContain('"saw" => typeof(global::Demo.SawShark)');
    // A leaf names the value of each level once, and the one below its middle level.
    const saw = getFile(outputs, "SawShark.cs");
    expect(saw).toContain('public override string Sharktype => "saw";');
    expect(saw).not.toContain("Kind");
    expect(saw).not.toContain("DiscriminatorConverter");
  });

  it("lists a derived type once, and hides a converter of a base", async () => {
    const { outputs } = await Emitter.compile(`${service}
      @discriminator("kind") model Fish { age: int32; }
      @discriminator("sharktype") model Shark extends Fish { kind: "shark"; sharktype: string; }
      model SawShark extends Shark { kind: "shark"; sharktype: "saw"; }
      op read(): Fish;
    `);

    const fish = getFile(outputs, "Fish.cs");
    expect(fish.match(/"shark" =>/g)).toHaveLength(1);
    // Validation is told of the models to check.
    expect(fish).toContain("(global::Demo.SawShark body) =>");
    expect(fish).not.toContain("(global::Demo.Shark body) =>");
    expect(fish).not.toContain("JsonDerivedType");
    expect(getFile(outputs, "Shark.cs")).toContain(
      "internal new sealed class DiscriminatorConverter",
    );
  });

  it("keeps an optional enum property optional when a literal narrows it", async () => {
    const { outputs } = await Emitter.compile(`${service}
      union PetKind { cat: "cat", dog: "dog" }
      model PetBase { kind?: PetKind; }
      model Dog extends PetBase { kind?: "dog"; }
      op read(): Dog;
    `);

    expect(getFile(outputs, "Dog.cs")).toContain("PetKind? Kind");
  });

  it("gives an override of an enum property the enum's type", async () => {
    const { outputs } = await Emitter.compile(`${service}
      union PetKind { cat: "cat", dog: "dog" }
      model PetBase { kind: PetKind; name: string; }
      model Cat extends PetBase { kind: "cat"; meow: boolean; }
      op read(): Cat;
    `);

    expect(getFile(outputs, "Cat.cs")).toContain("PetKind Kind");
  });

  it("keeps one abstract where nothing declares the property", async () => {
    const { outputs } = await Emitter.compile(`${service}
      @discriminator("kind") model Fish { size: int32; } op read(): Fish;
    `);

    expect(getFile(outputs, "Fish.cs")).toContain("public abstract record Fish");
  });

  it.each([
    ["commaDelimited", "Comma"],
    ["spaceDelimited", "Space"],
    ["pipeDelimited", "Pipe"],
    ["newlineDelimited", "Newline"],
  ])("writes a list encoded as %s as one string", async (encoding, delimiter) => {
    const { outputs } = await Emitter.compile(`${service}
      enum Color { Red: "red" }
      model Widget { @encode(ArrayEncoding.${encoding}) tags: string[]; @encode(ArrayEncoding.${encoding}) colors: Color[]; }
      op read(): Widget;
    `);

    const model = getFile(outputs, "Widget.cs");
    expect(model).toContain(`.DelimitedArrayConverter<string, `);
    expect(model).toContain(`Serialization.${delimiter}Delimiter>`);
    expect(model).toContain(`.DelimitedArrayConverter<global::Demo.Color, `);
  });

  it("writes a delimited list as an enumerable when asked", async () => {
    const { outputs } = await Emitter.compile(
      `${service} model Widget { @encode(ArrayEncoding.pipeDelimited) tags: string[]; } op read(): Widget;`,
      {
        compilerOptions: {
          options: { "sheridan-typespec-aspnet": { "collection-type": "enumerable" } },
        },
      },
    );

    expect(getFile(outputs, "Widget.cs")).toContain("DelimitedEnumerableConverter<string,");
  });

  it("uses enumerables when asked", async () => {
    const { outputs } = await Emitter.compile(
      `${service} model Widget { tags: string[]; } op read(): Widget;`,
      {
        compilerOptions: {
          options: { "sheridan-typespec-aspnet": { "collection-type": "enumerable" } },
        },
      },
    );

    expect(getFile(outputs, "Widget.cs")).toContain(
      "global::System.Collections.Generic.IEnumerable<string> Tags",
    );
  });

  it.each([
    [
      "model Base { ...Record<int32>; a?: int32; } model Widget extends Base { ...Record<int8>; }",
      "unsupported-type",
    ],
    ['model Widget { @encode("hex", string) raw: bytes; }', "unsupported-encoding"],
    ["model Widget { @encode(ArrayEncoding.pipeDelimited) ids: int32[]; }", "unsupported-encoding"],
    [
      "enum Level { a: 1, b: 2 } model Widget { @encode(ArrayEncoding.pipeDelimited) ids: Level[]; }",
      "unsupported-encoding",
    ],
    [
      "model A { x: string; } model B { y: string; } union U { a: A, b: B } model Widget { @encode(ArrayEncoding.pipeDelimited) ids: U[]; }",
      "unsupported-encoding",
    ],
    [
      "model Widget { @encode(ArrayEncoding.pipeDelimited) ids: (string | null)[]; }",
      "unsupported-encoding",
    ],
    ["enum Empty {} model Widget { e: Empty; }", "unsupported-type"],
    ['enum Mixed { a: 1, b: "b" } model Widget { e: Mixed; }', "unsupported-type"],
    ["union U { int32, int64 } model Widget { u: U; }", "unsupported-type"],
    ["enum E { a: 1, b: 2 } union U { E, int32 } model Widget { u: U; }", "unsupported-type"],
    ["union U { utcDateTime, boolean } model Widget { u: U; }", "unsupported-type"],
    ["model Base { a?: int32; } model Widget extends Base { a: int32; }", "unsupported-type"],
    [
      "model Base { a: string | int32; } model Widget extends Base { a: int32; }",
      "unsupported-type",
    ],
    ["model Widget { big: 1e40; }", "unsupported-type"],
    ["union U { uint8[], boolean } model Widget { u: U; }", "unsupported-type"],
  ])("writes nothing for %s", async (code, diagnostic) => {
    const [result, diagnostics] = await Emitter.compileAndDiagnose(
      `${service} ${code} op read(): Widget;`,
    );

    expectDiagnostics(diagnostics, { code: `sheridan-typespec-aspnet/${diagnostic}` });
    expect(result.outputs).toEqual({});
  });

  it("warns once however many body shapes hold the property", async () => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      @maxLength(2) scalar Link extends url;
      model Widget {
        @visibility(Lifecycle.Read) id: string;
        a?: Link[];
        ...Record<Link>;
      }
      @route("/a") interface Widgets {
        @get read(): Widget;
        @post create(@body widget: Widget): void;
        @patch update(@body patch: MergePatchUpdate<Widget>): void;
      }
    `);

    const found = diagnostics.filter(
      (d) => d.code === "sheridan-typespec-aspnet/constraint-not-checked",
    );
    expect(found).toHaveLength(2);
  });

  it.each([
    "model B { name: string; } model D extends B { @visibility(Lifecycle.Read) name: string; } @post op make(@body d: D): void;",
    '@discriminator("kind") model B { kind: string; name: string; } model D extends B { kind: "d"; @visibility(Lifecycle.Read) name: string; } @post op make(@body b: B): void;',
    "model B { x?: int32; } model D extends B { y: int32; } @patch op change(@body p: MergePatchUpdate<D>): void;",
    '@encode("unixTimestamp", int32) scalar At extends utcDateTime; model B { at: utcDateTime; } model D extends B { at: At; } op read(): D;',
  ])("writes nothing for %s", async (code) => {
    const [result, diagnostics] = await Emitter.compileAndDiagnose(`${service} ${code}`);

    expect(diagnostics.map((d) => d.code)).toContain("sheridan-typespec-aspnet/unsupported-type");
    expect(result.outputs).toEqual({});
  });

  it("reports a refused redeclaration once", async () => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      model B { @visibility(Lifecycle.Read) id: string; a?: int32; }
      model D extends B { a: int32; }
      @route("/a") interface A {
        @get read(): D;
        @post create(@body d: D): void;
        @put replace(@body d: D): void;
      }
    `);

    expect(
      diagnostics.filter((d) => d.code === "sheridan-typespec-aspnet/unsupported-type"),
    ).toHaveLength(1);
  });

  it("keeps large defaults exact and refuses ones that do not fit", async () => {
    const [result, diagnostics] = await Emitter.compileAndDiagnose(
      `${service} model Widget {
        a?: int64 = 9007199254740993;
        b?: uint64 = 18446744073709551615;
        c?: decimal = 1e29;
        d?: int32;
      } op read(): Widget;`,
    );
    const widget = getFile(result.outputs, "Widget.cs");

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/default-not-applied" });
    expect(widget).toContain("= 9007199254740993;");
    expect(widget).toContain("= 18446744073709551615UL;");
    expect(widget).toContain("JsonIgnoreCondition.WhenWritingNull");
  });

  it("warns once about a default it cannot write, however many versions copy it", async () => {
    const [, diagnostics] = await EmitterTester.compileAndDiagnose(`
      import "@typespec/http";
      import "@typespec/versioning";
      using Http;
      using Versioning;
      @service @versioned(Versions) namespace Demo;
      enum Versions { v1, v2 }
      model Widget { inner?: Inner = #{ x: 1 }; }
      model Inner { x: int32; }
      @route("/{version}") op read(@path version: Versions): Widget;
    `);

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/default-not-applied" });
  });

  it.each([
    [
      "an unchecked query constraint",
      '@route("/{version}") op read(@path version: Versions, @query @pattern("[^]") q: string): void;',
      "constraint-not-checked",
    ],
    [
      "an unsupported query type",
      '@route("/{version}") op read(@path version: Versions, @query q: unknown): void;',
      "unsupported-type",
    ],
  ])("warns once about %s, however many versions copy it", async (_, operation, code) => {
    const [, diagnostics] = await EmitterTester.compileAndDiagnose(`
      import "@typespec/http";
      import "@typespec/versioning";
      using Http;
      using Versioning;
      @service @versioned(Versions) namespace Demo;
      enum Versions { v1, v2, v3 }
      ${operation}
    `);

    expectDiagnostics(diagnostics, { code: `sheridan-typespec-aspnet/${code}` });
  });

  it("warns about a default it cannot write", async () => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(
      `${service} model Inner { x: int32; } model Widget { inner?: Inner = #{ x: 1 }; } op read(): Widget;`,
    );

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/default-not-applied" });
  });

  it("writes the defaults of lists, dates, times and durations", async () => {
    const outputs = (
      await Emitter.compile(`${service}
      model Widget {
        tags?: string[] = #["a", "b"];
        none?: string[] = #[];
        day?: plainDate = plainDate.fromISO("2024-01-01");
        wait?: duration = duration.fromISO("PT1H");
      }
      @get op read(): Widget;
    `)
    ).outputs;
    const widget = getFile(outputs, "Widget.cs");

    expect(widget).toContain('string[] Tags { get; init; } = new string[] { "a", "b" };');
    expect(widget).toContain("string[] None { get; init; } = new string[] { };");
    expect(widget).toContain('global::System.DateOnly.Parse("2024-01-01"');
    expect(widget).toContain('global::System.Xml.XmlConvert.ToTimeSpan("PT1H")');
  });
});

describe("secrets", () => {
  it("are left out of what a record prints, and marked as passwords", async () => {
    const outputs = (
      await Emitter.compile(`${service}
      @secret scalar Password extends string;
      model Login { user: string; @secret password: string; other?: Password; }
      model Plain { user: string; }
      @post op login(@body body: Login): Plain;
    `)
    ).outputs;
    const login = getFile(outputs, "Login.cs");

    expect(login).toContain("private bool PrintMembers(");
    expect(login).toContain('.Append((object?)Password is not null ? "***" : null)');
    expect(login).toContain('.Append((object?)Other is not null ? "***" : null)');
    expect(login).toContain(".Append((object?)User)");
    expect(login.match(/DataType\.Password\)\]/g)).toHaveLength(2);
    expect(getFile(outputs, "Plain.cs")).not.toContain("PrintMembers");
  });

  it("are printed through the base by derived records", async () => {
    const outputs = (
      await Emitter.compile(`${service}
      model Base { id: string; }
      model Login extends Base { @secret password: string; }
      @post op login(@body body: Login): void;
    `)
    ).outputs;

    expect(getFile(outputs, "Login.cs")).toContain("protected override bool PrintMembers(");
  });
});

describe("defaults that are dates or lists", () => {
  it("gives a delimited list its default", async () => {
    const outputs = (
      await Emitter.compile(`${service}
        model Widget { @encode(ArrayEncoding.commaDelimited) tags?: string[] = #["a"]; }
        @post op send(@body widget: Widget): void;
      `)
    ).outputs;

    expect(getFile(outputs, "Widget.cs")).toContain('new string[] { "a" }');
  });

  it.each([
    'duration = duration.fromISO("P2W")',
    'plainTime = plainTime.fromISO("10:11:12Z")',
    'plainDate = plainDate.fromISO("2023-02-29")',
    'utcDateTime = utcDateTime.fromISO("2024-01-01T00:00:00")',
    'offsetDateTime = offsetDateTime.fromISO("2024-01-01T00:00:00")',
  ])("leaves out %s, which would fail or depend on the server", async (declared) => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(
      `${service} model Widget { a?: ${declared}; } op read(): Widget;`,
    );

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/default-not-applied" });
  });
});

describe("secrets of other records", () => {
  it("are left out of the parts of a body, a result and an overridden property", async () => {
    const outputs = (
      await Emitter.compile(`${service}
        model Form { @secret password: HttpPart<string>; user: HttpPart<string>; }
        model Base { p: string; }
        model Derived extends Base { @secret p: string; }
        @route("/a") @post op send(@header contentType: "multipart/form-data", @multipartBody body: Form): void;
        @route("/b") @post op read(@body body: Derived): { @header @secret token: string; @body body: string };
      `)
    ).outputs;
    const all = Object.values(outputs).join("\n");

    expect(getFile(outputs, "Base.cs")).toContain('(object?)P is not null ? "***" : null');
    expect(all).toContain('(object?)Password is not null ? "***" : null');
    expect(all).toContain('(object?)Token is not null ? "***" : null');
  });
});

describe("constraints that cannot be checked", () => {
  it.each([
    '@pattern("[^]") s?: string;',
    '@pattern("\\\\p{Alphabetic}") s?: string;',
    '@pattern("\\\\p{Script=Greek}") s?: string;',
    '@pattern("[a-\\\\d]") s?: string;',
    '@minValue(utcDateTime.fromISO("2020-01-01T00:00:00Z")) d?: utcDateTime;',
    "@maxLength(5) u?: url;",
  ])("warns about %s", async (property) => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(
      `${service} model Widget { ${property} } op read(): Widget;`,
    );

    expect(diagnostics.map((d) => d.code)).toContain(
      "sheridan-typespec-aspnet/constraint-not-checked",
    );
  });
});

describe("dotNetPattern", () => {
  it.each([
    ["^\\p{Letter}+$", "^\\p{L}+(?![\\s\\S])"],
    ["\\P{Uppercase_Letter}", "\\P{Lu}"],
    ["[\\p{Decimal_Number}\\-\\_]", "[\\p{Nd}\\-_]"],
    ["\\p{Lu}\\p{IsBasicLatin}", "\\p{Lu}\\p{IsBasicLatin}"],
    // An escaped backslash before a "p" is no category.
    ["\\\\p{Letter}", "\\\\p{Letter}"],
    ["[a-z-\\d]", "[a-z-\\d]"],
    ["[^-\\d]", "[^-\\d]"],
    ["[\\w-.]", "[\\w-.]"],
    ["[$]", "[$]"],
    ["(?<year>\\d+)(?<!a)(?<=b)", "(?<year>\\d+)(?<!a)(?<=b)"],
    ["^[!-[]+$", "^[!-\\[]+(?![\\s\\S])"],
    ["^[ -[]+$", "^[ -\\[]+(?![\\s\\S])"],
    ["^[!#-[\\]-~]+$", "^[!#-\\[\\]-~]+(?![\\s\\S])"],
    ["^[a-z-[aeiou]]$", "^[a-z-\\[aeiou]](?![\\s\\S])"],
    ["[[^a]", "[\\[^a]"],
    ["^[(?<]\\w+>$", "^[(?<]\\w+>(?![\\s\\S])"],
    ["^[(?<]\\p{Letter}+>$", "^[(?<]\\p{L}+>(?![\\s\\S])"],
    ["^\\(\\?<[\\p{L}_][\\p{L}\\p{Nd}_]*>$", "^\\(\\?<[\\p{L}_][\\p{L}\\p{Nd}_]*>(?![\\s\\S])"],
    ["(?<année_2>a)\\k<année_2>", "(?<année_2>a)\\k<année_2>"],
    ["\\p{IsGreek}\\P{IsLatin-1Supplement}", "\\p{IsGreek}\\P{IsLatin-1Supplement}"],
    ["\\b\\B\\cJ\\f\\n\\r\\t\\v\\x41\\u0041[\\b]", "\\b\\B\\cJ\\f\\n\\r\\t\\v\\x41\\u0041[\\b]"],
    ["\\/\\@\\.\\-\\€", "\\/\\@\\.\\-\\€"],
    ["^\\é[\\é-ü]$", "^é[é-ü](?![\\s\\S])"],
    ["(a)\\<b>\\'c'", "(a)<b>'c'"],
    ["\\_", "\\_"],
    ["\\\\p\\_", "\\\\p_"],
  ])("writes %s as %s", (pattern, expected) => {
    expect(dotNetPattern(pattern)).toBe(expected);
  });

  it.each([
    "\\p{Emoji}",
    "\\p{Cased_Letter}",
    "\\p{gc=L}",
    "\\pL",
    "\\u{1F600}",
    "\\x4",
    "\\c1",
    "[]",
    "[^]",
    "[a-\\d]",
    "[%-\\p{L}]",
    "(?<$a>b)",
    "(?<a$>b)",
    "(?<1a>b)",
    "(?<𝑥>b)",
    "\\p{IsKlingon}",
    "\\p{IsBasicLatin1}",
    "\\A",
    "a\\Z",
    "a\\z",
    "\\G",
    "\\a",
    "\\e",
    "\\y",
    "[\\A]",
    "[\\B]",
    "[\\k]",
    "\\k",
    "\\k<a>",
  ])("refuses %s", (pattern) => {
    expect(dotNetPattern(pattern)).toBeUndefined();
  });
});

describe("required properties", () => {
  it("lets one be null only where the spec does", async () => {
    const { outputs } = await Emitter.compile(`${service}
      model Inner { a: string; }
      model Widget { note: string | null; list: string[] | null; inner: Inner | null; name: string; tags: string[]; }
      op read(@body body: Widget): void;
    `);

    const model = getFile(outputs, "Widget.cs");
    expect(model.match(/Required\(AllowEmptyStrings = true\)/g)).toHaveLength(2);
    expect(model).toContain("public required string? Note");
    expect(model).toContain("public required string[]? List");
  });
});

describe("values that are never null", () => {
  it("refuses null for bytes, a url and a property with a default", async () => {
    const { outputs } = await Emitter.compile(`${service}
      model Widget { data: bytes; link: url; label?: string = "x"; kind: "cat"; maybe: url | null; }
      op read(@body body: Widget): void;
    `);

    const model = getFile(outputs, "Widget.cs");
    expect(model.match(/Required\(AllowEmptyStrings = true\)/g)).toHaveLength(2);
    expect(model.match(/NoNulls\(Depth = 0\)/g)).toHaveLength(2);
  });
});

describe("stringLiteral", () => {
  it("escapes what C# cannot hold in a string", () => {
    expect(stringLiteral('a"b\\c\n\u0007 ')).toBe('"a\\"b\\\\c\\n\\u0007\\u2028"');
  });
});
