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
    ["model Node { next: Node; } op read(): Node;", "default!"],
    ["op read(): { @statusCode code: 400 };", "NotImplementedException"],
  ])("mocks %s", async (code, expected) => {
    const { stub } = await compile(code, { mocks: true });

    expect(await stub("DemoService.cs")).toContain(expected);
  });

  it("allows deprecated names only when the spec has some", async () => {
    const marked = await compile('\n#deprecated "old"\nop read(): Widget;');
    const plain = await compile("op read(): Widget;");

    expect(await marked.stub("DemoService.cs")).toContain("#pragma warning disable");
    expect(await plain.stub("DemoService.cs")).not.toContain("#pragma");
  });
});
