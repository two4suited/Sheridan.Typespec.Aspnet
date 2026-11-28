import { expectDiagnostics } from "@typespec/compiler/testing";
import { describe, expect, it } from "vitest";
import { stringLiteral } from "../dist/src/render/shared/writer.js";
import { HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

const Emitter = HttpTester.emit("typespec-aspnet");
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

  it("uses enumerables when asked", async () => {
    const { outputs } = await Emitter.compile(
      `${service} model Widget { tags: string[]; } op read(): Widget;`,
      { compilerOptions: { options: { "typespec-aspnet": { "collection-type": "enumerable" } } } },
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
    ["enum Empty {} model Widget { e: Empty; }", "unsupported-type"],
    ['enum Mixed { a: 1, b: "b" } model Widget { e: Mixed; }', "unsupported-type"],
    ['union U { "a", int32 } model Widget { u: U; }', "unsupported-type"],
    ["union U { int32, float64 } model Widget { u: U; }", "unsupported-type"],
    [
      "model A { x?: string; } model B { y?: string; } union U { A, B } model Widget { u: U; }",
      "unsupported-type",
    ],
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

    expectDiagnostics(diagnostics, { code: `typespec-aspnet/${diagnostic}` });
    expect(result.outputs).toEqual({});
  });

  it.each([
    ["@maxLength(2) scalar Short extends string; model Widget { a: Short[]; }", 1],
    ["@maxLength(2) scalar Short extends string; model Widget { a?: Record<Short[]> | null; }", 1],
    ["@maxItems(2) model Few is Array<string>; model Widget { a: Few[]; }", 1],
    ["@minValue(1) scalar One extends int32; model Widget { x?: int32; ...Record<One>; }", 1],
    ["@maxItems(2) model Few is Array<string>; model Widget { a: Few; }", 0],
    ["@maxLength(2) scalar Short extends string; model Widget { a: (Short | int32)[]; }", 1],
    ["@maxLength(2) scalar Short extends string; model Widget { a: Short[] | int32; }", 1],
    [
      "@maxLength(2) scalar Short extends string; union U { s: Short, i: int32 } model Widget { a: U[]; }",
      1,
    ],
    ['@format("hostname") scalar Host extends string; model Widget { a: Host[]; }', 0],
    ['@format("uuid") scalar Key extends string; model Widget { a: Key[]; }', 1],
  ])("warns about unchecked values in %s", async (code, count) => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(
      `${service} ${code} op read(): Widget;`,
    );

    const found = diagnostics.filter((d) => d.code === "typespec-aspnet/constraint-not-checked");
    expect(found).toHaveLength(count);
  });

  it("warns once however many body shapes hold the property", async () => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      @maxLength(2) scalar Short extends string;
      model Widget {
        @visibility(Lifecycle.Read) id: string;
        a?: Short[];
        ...Record<Short>;
      }
      @route("/a") interface Widgets {
        @get read(): Widget;
        @post create(@body widget: Widget): void;
        @patch update(@body patch: MergePatchUpdate<Widget>): void;
      }
    `);

    const found = diagnostics.filter((d) => d.code === "typespec-aspnet/constraint-not-checked");
    expect(found).toHaveLength(2);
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

    expectDiagnostics(diagnostics, { code: "typespec-aspnet/default-not-applied" });
    expect(widget).toContain("= 9007199254740993;");
    expect(widget).toContain("= 18446744073709551615UL;");
    expect(widget).toContain("JsonIgnoreCondition.WhenWritingNull");
  });

  it("warns about a default it cannot write", async () => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(
      `${service} model Widget { tags?: string[] = #["a"]; } op read(): Widget;`,
    );

    expectDiagnostics(diagnostics, { code: "typespec-aspnet/default-not-applied" });
  });
});

describe("constraints that cannot be checked", () => {
  it.each([
    '@pattern("[^]") s?: string;',
    '@minValue(utcDateTime.fromISO("2020-01-01T00:00:00Z")) d?: utcDateTime;',
    "@maxLength(5) u?: url;",
  ])("warns about %s", async (property) => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(
      `${service} model Widget { ${property} } op read(): Widget;`,
    );

    expect(diagnostics.map((d) => d.code)).toContain("typespec-aspnet/constraint-not-checked");
  });
});

describe("stringLiteral", () => {
  it("escapes what C# cannot hold in a string", () => {
    expect(stringLiteral('a"b\\c\n\u0007 ')).toBe('"a\\"b\\\\c\\n\\u0007\\u2028"');
  });
});
