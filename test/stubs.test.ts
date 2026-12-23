import { resolvePath } from "@typespec/compiler";
import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";

const Emitter = HttpTester.emit("sheridan-typespec-aspnet");
const service = "@service namespace Demo; model Widget { name: string; }";

async function compile(
  code: string,
  options: Record<string, unknown> = {},
  files: Record<string, string> = {},
) {
  const [result] = await Emitter.compileAndDiagnose(
    { "main.tsp": `${service} ${code}`, ...files },
    { compilerOptions: { options: { "sheridan-typespec-aspnet": options } } },
  );
  /** A file of the host project, or undefined when there is none. */
  async function stub(path: string): Promise<string | undefined> {
    const { program } = result;
    try {
      const full = resolvePath(program.projectRoot, "server/Demo.Api/Services", path);
      return (await program.host.readFile(full)).text;
    } catch {
      return undefined;
    }
  }
  return { result, stub };
}

const widgets = `
  @route("/widgets") interface Widgets {
    @get read(@path id: string): Widget | { @statusCode code: 404 };
  }
`;

describe("service stubs", () => {
  it("keeps the namespace of a stub whose folder the platform does not allow", async () => {
    const { stub } = await compile(`namespace Aux { interface Cables { @get list(): string; } }`);

    const written = await stub("Aux_/CablesService.cs");
    expect(written).toContain("namespace Demo.Api.Services.Aux;");
  });

  it("writes a class that says nothing is implemented", async () => {
    const { stub } = await compile(widgets);

    await expect(await stub("WidgetsService.cs")).toMatchFileSnapshot("snapshots/WidgetsStub.cs");
  });

  it("returns sample data with mocks", async () => {
    const { stub } = await compile(widgets, { mocks: true });

    await expect(await stub("WidgetsService.cs")).toMatchFileSnapshot(
      "snapshots/WidgetsMockStub.cs",
    );
  });

  it("adds a stub for a new interface and leaves existing ones", async () => {
    const { stub } = await compile(
      `${widgets} @route("/parts") interface Parts { @get read(): Widget; }`,
      {},
      { "server/Demo.Api/Services/WidgetsService.cs": "mine" },
    );

    expect(await stub("WidgetsService.cs")).toBe("mine");
    expect(await stub("PartsService.cs")).toContain(
      "class PartsService : global::Demo.IPartsService",
    );
  });

  it("follows the namespace of the interface", async () => {
    const { stub } = await compile("namespace Admin { interface Users { read(): Widget; } }");

    expect(await stub("Admin/UsersService.cs")).toContain("namespace Demo.Api.Services.Admin;");
  });

  it("writes no stub without a host", async () => {
    const { stub } = await compile(widgets, { "scaffold-host": false });

    expect(await stub("WidgetsService.cs")).toBeUndefined();
  });

  it.each([
    ['@example(#{ name: "typed" }) model Part { name: string; } op read(): Part;', '"typed"'],
    ['model Part { @example("held") name: string; } op read(): Part;', '"held"'],
    ['@opExample(#{ returnType: #{ name: "returned" } }) op read(): Widget;', '"returned"'],
    [
      'model Part { @example(utcDateTime.fromISO("not a date")) at: utcDateTime; } op read(): Part;',
      '"2025-01-01T00:00:00Z"',
    ],
    ["model Node { next: Node; } op read(): Node;", "NotImplementedException"],
    [
      "model Node { next?: Node; all: Node[]; } op read(): Node;",
      "All = new global::Demo.Node[] { }",
    ],
    ['model Part { @example("http://[") site: url; } op read(): Part;', '"https://example.com/"'],
    [
      'model Part { @example(utcDateTime.fromISO("9999-12-31T23:00:00-05:00")) at: utcDateTime; } op read(): Part;',
      '"2025-01-01T00:00:00Z"',
    ],
    [
      'enum Kind { a, b } @discriminator("kind") model Shape { kind: Kind; } model A extends Shape { kind: Kind.a; } model B extends Shape { kind: Kind.b; } @opExample(#{ returnType: #{ kind: Kind.b } }) op read(): Shape;',
      "new global::Demo.B()",
    ],
    [
      '@opExample(#{ returnType: #{ etag: "v1", name: "own" } }) op read(): { @header etag: string; name: string; };',
      'Name = "own"',
    ],
    [
      '@opExample(#{ returnType: #{ status: 203, name: "x" } }) op read(): { @statusCode status: 202 | 203; name: string; };',
      "NonAuthoritativeInformation",
    ],
    ["op read(): { @statusCode code: 400 };", "NotImplementedException"],
  ])("mocks %s", async (code, expected) => {
    const { stub } = await compile(code, { mocks: true });

    expect(await stub("DemoService.cs")).toContain(expected);
  });

  it("writes the data of each model once", async () => {
    const levels = [0, 1, 2, 3, 4, 5]
      .map((n) => `model M${n} { a: M${n + 1}; b: M${n + 1}; c: M${n + 1}[]; }`)
      .join(" ");
    const { stub } = await compile(`${levels} model M6 { name: string; } op read(): M0;`, {
      mocks: true,
    });

    const written = (await stub("DemoService.cs"))!;
    expect(written.match(/new global::Demo\.M6\b(?!\[)/g)).toHaveLength(1);
    expect(written).not.toContain("default!");
    expect(written.length).toBeLessThan(6000);
  });

  it("allows deprecated names only when the spec has some", async () => {
    const marked = await compile('\n#deprecated "old"\nop read(): Widget;');
    const plain = await compile("op read(): Widget;");

    expect(await marked.stub("DemoService.cs")).toContain("#pragma warning disable");
    expect(await plain.stub("DemoService.cs")).not.toContain("#pragma");
  });
});

describe("service registration", () => {
  async function generated(code: string, options: Record<string, unknown> = {}) {
    const { result } = await compile(code, options);
    const { outputs } = result;
    const program = await result.program.host
      .readFile(resolvePath(result.program.projectRoot, "server/Demo.Api/Program.cs"))
      .then((file) => file.text)
      .catch(() => undefined);
    const setup = outputs["Demo.Generated/DemoApiExtensions.cs"];
    return { setup, program };
  }

  it("registers each stub and checks for it at startup", async () => {
    const { setup, program } = await generated(widgets);

    const line =
      "builder.Services.AddScoped<global::Demo.IWidgetsService, global::Demo.Api.Services.WidgetsService>();";
    expect(program).toContain(line);
    expect(setup).toContain("IsService(typeof(global::Demo.IWidgetsService))");
    expect(setup).toContain(line);
  });

  it("names a class of the developer's when there is no host", async () => {
    const { setup, program } = await generated(widgets, { "scaffold-host": false });

    expect(program).toBeUndefined();
    expect(setup).toContain("global::Demo.IWidgetsService, YourWidgetsService>();");
  });

  it("renames a stub that a generated type would clash with", async () => {
    const clash = `
      namespace Api.Services { model WidgetsService { name: string; } }
      interface Widgets { read(): Api.Services.WidgetsService; }
    `;
    const { program } = await generated(clash);
    const { stub } = await compile(clash);

    expect(program).toContain("global::Demo.Api.Services.WidgetsServiceStub>();");
    expect(await stub("WidgetsServiceStub.cs")).toContain("class WidgetsServiceStub :");
  });

  it("tells placeholders of the same name apart", async () => {
    const { setup } = await generated(
      'namespace A { interface Parts { read(): Widget; } } namespace B { interface Parts { @route("/b") read(): Widget; } }',
      { "scaffold-host": false },
    );

    expect(setup).toContain("YourAPartsService>();");
    expect(setup).toContain("YourBPartsService>();");
  });

  it("checks nothing when there are no services", async () => {
    const { setup, program } = await generated("");

    expect(setup).not.toContain("IsService");
    expect(program).toContain("// Register your implementation of each service interface here.");
  });
});
