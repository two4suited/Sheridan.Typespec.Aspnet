import { getSourceLocation, NoTarget, type Diagnostic } from "@typespec/compiler";
import { expectDiagnostics } from "@typespec/compiler/testing";
import { deepStrictEqual, ok, strictEqual } from "node:assert";
import { describe, expect, it } from "vitest";
import { EmitterTester } from "./tester.js";

const service = (code: string) =>
  `import "@typespec/http"; using Http; @service namespace Demo { ${code} }`;

/** The text a diagnostic points at, or undefined when it points at nothing in a file. */
function pointedAt({ target }: Diagnostic): string | undefined {
  if (target === NoTarget) return undefined;
  const location = getSourceLocation(target);
  if (!location || location.isSynthetic || location.file.path.startsWith("<")) return undefined;
  return location.file.text.slice(location.pos, location.end);
}

/** Compiles a spec holding one unsupported construct, which must be an error at its place. */
async function refused(code: string, at: string, expected = "unsupported-type") {
  const [{ outputs }, diagnostics] = await EmitterTester.compileAndDiagnose(service(code));
  const errors = diagnostics.filter((diagnostic) => diagnostic.severity === "error");
  ok(errors.length > 0, "Expected an error.");
  strictEqual(errors[0].code, `sheridan-typespec-aspnet/${expected}`);
  const places = errors.map((error) => {
    const text = pointedAt(error);
    ok(text !== undefined, `No source location: ${error.message}`);
    return text;
  });
  ok(
    places.some((text) => text.includes(at)),
    `Expected "${at}" in one of: ${places.join(" | ")}`,
  );
  deepStrictEqual(Object.keys(outputs), [], "Nothing is written when there is an error.");
}

describe("diagnostics", () => {
  it("surfaces compiler errors", async () => {
    const diagnostics = await EmitterTester.diagnose("model Widget { owner: Missing; }");

    expectDiagnostics(diagnostics, { code: "invalid-ref" });
  });

  it("rejects an unknown emitter option", async () => {
    const diagnostics = await EmitterTester.diagnose("namespace Demo;", {
      compilerOptions: { options: { "sheridan-typespec-aspnet": { nope: true } } },
    });

    expectDiagnostics(diagnostics, { code: "invalid-schema" });
  });
});

describe("unsupported constructs", () => {
  it.each([
    [
      "a multipart body that is not a form",
      `model Form { name: HttpPart<string>; }
       @post op send(@header contentType: "multipart/mixed", @multipartBody form: Form): void;`,
      "send",
    ],
    [
      "a streamed body",
      `op read(): { @header contentType: "text/event-stream"; @body body: string };`,
      "read",
    ],
    ["a void property", `model M { gone: void; } op read(): M;`, "gone"],
    ["a list of void", `model M { gone: void[]; } op read(): M;`, "gone"],
    ["a list of never", `model M { gone: never[]; } op read(): M;`, "gone"],
    ["a void parameter", `op read(@query gone: void): void;`, "gone"],
    ["a never parameter", `op read(@query gone: never): void;`, "gone"],
    ["a void response header", `op read(): { @header gone: void };`, "gone"],
    ["void as a template argument", `model M<T> { gone: T; } op read(): M<void>;`, "gone"],
    ["a dictionary of void", `model M is Record<void>; op read(): M;`, "model M"],
    ["a named list of void", `model L is Array<void>; op read(): L;`, "model L"],
    ["a tuple", `model M { pair: [string, int32]; } op read(): M;`, "pair"],
    ["a null property", `model M { gone: null; } op read(): M;`, "gone"],
    ["a scalar with no base", `scalar odd; model M { gone: odd; } op read(): M;`, "gone"],
    [
      "a model of lists in a query",
      `model M { x: string[] } op read(@query filter: M): void;`,
      "filter",
    ],
  ])("refuses %s where it is written", async (_, code, at) => {
    await refused(code, at);
  });

  it("says once that void cannot be a case of a union", async () => {
    const diagnostics = await EmitterTester.diagnose(
      service(`model M { gone: string | void; } op read(): M;`),
    );
    strictEqual(diagnostics.length, 1, diagnostics.map(({ message }) => message).join("\n"));
  });

  it("points a clash of authentication schemes at the second scheme", async () => {
    await refused(
      `model A is ApiKeyAuth<ApiKeyLocation.header, "x"> {}
       model a is ApiKeyAuth<ApiKeyLocation.header, "y"> {}
       @route("/one") @useAuth(A) op one(): void;
       @route("/two") @useAuth(a) op two(): void;`,
      "model a is",
      "duplicate-scheme",
    );
  });
});

describe("unions that hold themselves", () => {
  const found = async (code: string, openapi = true) =>
    (
      await EmitterTester.diagnose(service(code), {
        compilerOptions: { options: { "sheridan-typespec-aspnet": { openapi } } },
      })
    ).map(({ code }) => code.split("/")[1]);

  it.each([
    ["a model", "model Node { name: string; next?: Tree; } union Tree { Node, string }"],
    ["a list in a model", "model Node { all: Tree[]; } union Tree { Node, string }"],
    ["a dictionary", "model Node { by: Record<Tree>; } union Tree { Node, int32 }"],
  ])("are refused through %s, once", async (_, types) => {
    expect(await found(`${types} model Wrap { tree: Tree } op read(): Wrap;`)).toEqual([
      "recursive-union",
    ]);
  });

  it("are generated when no document is served", async () => {
    const code = `model Node { next?: Tree; name: string; } union Tree { Node, string }
      model Wrap { tree: Tree } op read(): Wrap;`;

    expect(await found(code, false)).toEqual([]);
  });

  it.each([
    [
      "a discriminated model",
      `@discriminator("kind") model Base { kind: string; }
      model Node extends Base { kind: "node"; next?: Tree; name: string; } union Tree { Node, string }`,
    ],
    [
      "a base model",
      "model Held { next?: Tree; } model Node extends Held { name: string; } union Tree { Node, string }",
    ],
  ])("are refused through %s", async (_, types) => {
    expect(await found(`${types} model Wrap { tree: Tree } op read(): Wrap;`)).toEqual([
      "recursive-union",
    ]);
  });

  it("are reported once, with a merge patch beside them", async () => {
    const code = `model Node { name: string; next?: Tree; } union Tree { Node, string }
      model Wrap { tree?: Tree; }
      @route("/a") op read(): Wrap;
      @route("/b") @patch op write(@body body: MergePatchUpdate<Wrap>): void;`;

    expect(await found(code)).toEqual(["recursive-union"]);
  });

  it.each([
    [
      "a case that is a list",
      "model Node { next?: Tree; name: string; } union Tree { Node[], string }",
    ],
    [
      "additional properties",
      "model Node { name: string; ...Record<Tree> } union Tree { Node, string }",
    ],
    [
      "a discriminated union",
      `model Node { next?: Tree; } model Leaf { size: int32; }
      @discriminated union Tree { node: Node, leaf: Leaf }`,
    ],
    [
      "a discriminated union on the way",
      `model Node { via: Knot; } model Leaf { size: int32; } model Held { next?: Tree; }
      @discriminated union Knot { held: Held, leaf: Leaf } union Tree { Node, string }`,
    ],
  ])("are not seen through %s", async (_, types) => {
    expect(await found(`${types} model Wrap { tree: Tree } op read(): Wrap;`)).toEqual([]);
  });

  it("do not take in a model that holds itself, or a union that does not", async () => {
    const code = `model Node { name: string; next?: Node; } union Either { Node, string }
      model Wrap { found: Either } op read(): Wrap;`;

    expect(await found(code)).toEqual([]);
  });
});

describe("encodings of whole bodies", () => {
  const warned = async (code: string) =>
    (await EmitterTester.diagnose(service(code))).map(({ code }) => code.split("/")[1]);

  it.each([
    ["in a response", `@encode("custom") scalar S extends duration; op r(): S[];`],
    ["in a request", `@encode("custom") scalar S extends duration; op r(@body b: S[]): void;`],
    [
      "of a text body",
      `op r(@header contentType: "text/plain", @body @encode("custom") b: duration): void;`,
    ],
    [
      "in a part",
      `@encode("custom") scalar S extends duration; @post op r(
        @header contentType: "multipart/form-data", @multipartBody parts: { a: HttpPart<S[]> }): void;`,
    ],
  ])("warns of one that cannot be generated, %s", async (_, code) => {
    deepStrictEqual(await warned(code), ["body-encoding-not-applied"]);
  });

  it("says nothing of encodings that are applied, or of a model", async () => {
    deepStrictEqual(
      await warned(`@encode("seconds", int32) scalar S extends duration;
        model M { @encode("seconds", int32) d: duration }
        @route("/a") op a(): S[]; @route("/b") op b(): M[]; @route("/c") op c(): utcDateTime[];
        @route("/d") op d(@body b: Record<S>): void;`),
      [],
    );
  });
});

describe("operations outside the service", () => {
  const warnings = async (code: string) =>
    (await EmitterTester.diagnose(`import "@typespec/http"; using Http; ${code}`)).map(
      (diagnostic) => [diagnostic.code.split("/")[1], pointedAt(diagnostic)],
    );

  it("warns of each, at its place", async () => {
    const found = await warnings(`
      @service namespace Demo { op served(): void; }
      @route("/a") op atRoot(): void;
      namespace Other { @route("/b") interface Things { lost(): void; } }`);

    deepStrictEqual(
      found.map(([code]) => code),
      ["operation-outside-service", "operation-outside-service"],
    );
    ok(found[0][1]!.includes("atRoot"));
    ok(found[1][1]!.includes("lost"));
  });

  it("says nothing of those a served operation reuses", async () => {
    deepStrictEqual(
      await warnings(`
        namespace Shared {
          interface Reading { read(): void; }
          op ping(): void;
          op Template<T>(): T;
          interface Many<T> { all(): T[]; }
        }
        @service namespace Demo {
          @route("/a") interface Things extends Shared.Reading {}
          @route("/b") op ping is Shared.ping;
          @route("/c") op one is Shared.Template<string>;
          @route("/d") interface Names extends Shared.Many<string> {}
        }`),
      [],
    );
  });

  it("says nothing without a service, as the whole spec is served", async () => {
    deepStrictEqual(await warnings(`namespace Demo { op read(): void; }`), [
      ["default-project-name", undefined],
    ]);
  });
});
