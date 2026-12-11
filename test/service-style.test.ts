import { resolvePath } from "@typespec/compiler";
import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

const spec = `@service namespace Demo;
  model Widget { id: string; name: string; }
  model Problem { message: string; }
  @route("/widgets") interface Widgets {
    /** Reads one. */
    @get read(@path id: string): Widget | { @statusCode _: 404; @body body: Problem };
    @post create(@body widget: Widget): { @statusCode _: 201; @body body: Widget };
  }
  @route("/ping") @get op ping(): void;
`;

describe.each(["minimal", "controllers"] as const)("service-style: handlers with %s", (style) => {
  const emit = async (options: Record<string, unknown> = {}) => {
    const tester = HttpTester.emit("sheridan-typespec-aspnet", {
      style,
      "service-style": "handlers",
      ...options,
    });
    const [{ outputs }, diagnostics] = await tester.compileAndDiagnose(spec);
    return {
      outputs,
      found: diagnostics.map((d) => d.code.replace("sheridan-typespec-aspnet/", "")),
    };
  };

  it("writes one interface for each operation, with one method", async () => {
    const { outputs, found } = await emit();

    expect(found).toEqual([]);
    const read = getFile(outputs, "IWidgetsReadHandler.cs");
    expect(read).toContain("public interface IWidgetsReadHandler");
    expect(read).toContain("Task<WidgetsReadResult> HandleAsync(");
    expect(read).toContain("Reads one.");
    expect(read).not.toContain("CreateAsync");
    expect(getFile(outputs, "IWidgetsCreateHandler.cs")).toContain("HandleAsync(");
    expect(getFile(outputs, "IDemoPingHandler.cs")).toContain("HandleAsync(");
    expect(Object.keys(outputs).some((path) => path.endsWith("IWidgetsService.cs"))).toBe(false);
    // The result of an operation is the same as with an interface for the group.
    expect(Object.keys(outputs).some((path) => path.endsWith("WidgetsReadResult.cs"))).toBe(true);
  });

  it("calls each handler from its own route class", async () => {
    const { outputs } = await emit();

    const body = Object.entries(outputs)
      .filter(([path]) => /Widgets(Read|Create)(Endpoints|Controller)\.cs$/.test(path))
      .map(([, text]) => text)
      .join("\n");
    expect(body).toContain("IWidgetsReadHandler");
    expect(body).toContain("IWidgetsCreateHandler");
    expect(body).not.toContain("IWidgetsService");
  });

  it("keeps the interface for a group by default", async () => {
    const tester = HttpTester.emit("sheridan-typespec-aspnet", { style });
    const [{ outputs }] = await tester.compileAndDiagnose(spec);

    expect(getFile(outputs, "IWidgetsService.cs")).toContain("ReadAsync(");
    expect(Object.keys(outputs).some((path) => path.endsWith("IWidgetsReadHandler.cs"))).toBe(
      false,
    );
  });

  it("numbers the name of a handler that another group takes, at the operation", async () => {
    const tester = HttpTester.emit("sheridan-typespec-aspnet", {
      style,
      "service-style": "handlers",
    });
    const [{ outputs }, diagnostics] = await tester.compileAndDiagnose(`@service namespace Demo;
      @route("/a") interface Widgets { @get readAll(): string; }
      @route("/b") interface WidgetsRead { @get all(): string; }
    `);

    const clashes = diagnostics.filter((d) => d.code === "sheridan-typespec-aspnet/name-collision");
    expect(clashes.length).toBeGreaterThan(0);
    expect(Object.keys(outputs).some((path) => path.endsWith("IWidgetsReadAllHandler2.cs"))).toBe(
      true,
    );
  });

  it("says handler where the host registers one", async () => {
    const tester = HttpTester.emit("sheridan-typespec-aspnet", {
      style,
      "service-style": "handlers",
    });
    const [{ outputs }] = await tester.compileAndDiagnose(spec);

    expect(getFile(outputs, "DemoApiExtensions.cs")).toContain(
      "Register an implementation of each handler before",
    );
    const service = HttpTester.emit("sheridan-typespec-aspnet", { style });
    const [{ outputs: grouped }] = await service.compileAndDiagnose(spec);
    expect(getFile(grouped, "DemoApiExtensions.cs")).toContain(
      "Register an implementation of each service before",
    );
  });

  it("says handler in the comment of the scaffolded host", async () => {
    const tester = HttpTester.emit("sheridan-typespec-aspnet", {
      style,
      "service-style": "handlers",
    });
    const [result] = await tester.compileAndDiagnose(spec);
    const { program } = result;
    const program_ = (
      await program.host.readFile(resolvePath(program.projectRoot, "server", "Demo.Api/Program.cs"))
    ).text;

    expect(program_).toContain("add a line for each new handler.");
  });

  it("names the validators too where the spec has them", async () => {
    const tester = HttpTester.emit("sheridan-typespec-aspnet", {
      style,
      "service-style": "handlers",
    });
    const [{ outputs, program }] = await tester
      .compileAndDiagnose(
        `@service @useAuth(ApiKeyAuth<ApiKeyLocation.header, "x-key">) namespace Demo;
      @route("/a") @get op read(): string;`,
      )
      .then(([result]) => [result] as const);

    const setup = getFile(outputs, "DemoApiExtensions.cs");
    expect(setup).toContain("Register an implementation of each handler and validator before");
    expect(setup).toContain("every handler and validator is registered");
    expect(setup).toContain("A handler or validator is missing.");
    const host = (
      await program.host.readFile(resolvePath(program.projectRoot, "server", "Demo.Api/Program.cs"))
    ).text;
    expect(host).toContain("add a line for each new handler and validator.");
  });
});
