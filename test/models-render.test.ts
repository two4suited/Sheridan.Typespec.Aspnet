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
    ["model Widget { more: Record<utcDateTime>; }", "unsupported-type"],
    ["model Widget { a: string; ...Record<int32>; }", "unsupported-type"],
    ["enum Color { Red } model Widget { color: Color; }", "unsupported-type"],
    ['model Widget { @encode("hex", string) raw: bytes; }', "unsupported-encoding"],
  ])("writes nothing for %s", async (code, diagnostic) => {
    const [result, diagnostics] = await Emitter.compileAndDiagnose(
      `${service} ${code} op read(): Widget;`,
    );

    expectDiagnostics(diagnostics, { code: `typespec-aspnet/${diagnostic}` });
    expect(result.outputs).toEqual({});
  });

  it("warns about a default it cannot write", async () => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(
      `${service} model Widget { tags?: string[] = #["a"]; } op read(): Widget;`,
    );

    expectDiagnostics(diagnostics, { code: "typespec-aspnet/default-not-applied" });
  });
});

describe("stringLiteral", () => {
  it("escapes what C# cannot hold in a string", () => {
    expect(stringLiteral('a"b\\c\n\u0007 ')).toBe('"a\\"b\\\\c\\n\\u0007\\u2028"');
  });
});
