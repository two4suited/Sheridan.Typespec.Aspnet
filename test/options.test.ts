import { resolvePath, type EmitContext } from "@typespec/compiler";
import { expectDiagnosticEmpty, expectDiagnostics } from "@typespec/compiler/testing";
import { ok } from "node:assert";
import { describe, expect, it } from "vitest";
import { isInside } from "../dist/src/paths.js";
import { resolveOptions } from "../dist/src/options.js";
import type { AspNetEmitterOptions } from "../src/lib.js";
import { EmitterTester, Tester } from "./tester.js";

const service = "@service namespace Acme.Widgets;";

function withOptions(options: Record<string, unknown>) {
  return { compilerOptions: { options: { "sheridan-typespec-aspnet": options } } };
}

/** Resolves options against a compiled spec, with a fixed output folder. */
async function resolve(options: AspNetEmitterOptions, code = service) {
  const { program } = await Tester.compile(code);
  const resolved = resolveOptions({
    program,
    options,
    emitterOutputDir: "/project/tsp-output/sheridan-typespec-aspnet",
  } as EmitContext<AspNetEmitterOptions>);
  ok(resolved, "Expected the options to be valid");
  return { ...resolved, projectRoot: program.projectRoot };
}

describe("option defaults", () => {
  it("applies every default", async () => {
    const resolved = await resolve({});

    expect(resolved).toMatchObject({
      style: "minimal",
      projectName: "Acme.Widgets",
      rootNamespace: "Acme.Widgets",
      scaffoldHost: true,
      scaffoldTests: false,
      mocks: false,
      generatedFolder: true,
      generatedProject: true,
      openapi: true,
      collectionType: "array",
    });
    expect(resolved.hostOutputDir).toBe(resolvePath(resolved.projectRoot, "server"));
  });

  it("lets the root namespace follow the project name", async () => {
    const resolved = await resolve({ "project-name": "Shop" });

    expect(resolved).toMatchObject({ projectName: "Shop", rootNamespace: "Shop" });
  });

  it("keeps an explicit root namespace", async () => {
    const resolved = await resolve({ "project-name": "Shop", "root-namespace": "Contoso.Shop" });

    expect(resolved.rootNamespace).toBe("Contoso.Shop");
  });

  it("uses ServiceProject when there is no service namespace", async () => {
    const [, diagnostics] = await EmitterTester.compileAndDiagnose("namespace Demo;");

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/default-project-name" });
  });

  it("requires a project name for several services", async () => {
    const code = "@service namespace A {} @service namespace B {}";

    expectDiagnostics(await EmitterTester.diagnose(code), {
      code: "sheridan-typespec-aspnet/project-name-required",
    });
    expectDiagnosticEmpty(
      await EmitterTester.diagnose(code, withOptions({ "project-name": "Shop" })),
    );
  });
});

describe("option validation", () => {
  it.each([
    ["style", "mvc", "invalid-schema"],
    ["collection-type", "list", "invalid-schema"],
    ["service-style", "group", "invalid-schema"],
    ["aot", "yes", "invalid-schema"],
    ["mocks", "yes", "invalid-schema"],
    ["host-output-dir", "relative/folder", "config-path-absolute"],
  ])("rejects %s = %s", async (option, value, code) => {
    const diagnostics = await EmitterTester.diagnose(service, withOptions({ [option]: value }));

    expectDiagnostics(diagnostics, { code });
  });

  const badNames = ["", "1Shop", "Acme..Widgets", "Acme-Widgets", "../Shop", "class", "A.int"];

  it.each(
    ["project-name", "root-namespace"].flatMap((option) => badNames.map((name) => [option, name])),
  )("rejects %s = %j", async (option, value) => {
    const [result, diagnostics] = await EmitterTester.compileAndDiagnose(
      service,
      withOptions({ [option]: value }),
    );

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/invalid-name" });
    expect(result.outputs).toEqual({});
  });

  it.each(["namespace `My-Api`", "namespace `class`"])(
    "rejects a service %s that C# cannot use",
    async (declaration) => {
      const [result, diagnostics] = await EmitterTester.compileAndDiagnose(
        `@service ${declaration};`,
      );

      expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/invalid-service-name" });
      expect(result.outputs).toEqual({});
    },
  );

  it("accepts an unusable service name when project-name replaces it", async () => {
    const diagnostics = await EmitterTester.diagnose(
      "@service namespace `My-Api`;",
      withOptions({ "project-name": "MyApi" }),
    );

    expectDiagnosticEmpty(diagnostics);
  });

  it("accepts a dotted name with non-ASCII letters", async () => {
    const diagnostics = await EmitterTester.diagnose(
      service,
      withOptions({ "project-name": "Företag.Widgets_2" }),
    );

    expectDiagnosticEmpty(diagnostics);
  });

  it("rejects a scaffolded host without a generated project", async () => {
    const [result, diagnostics] = await EmitterTester.compileAndDiagnose(
      service,
      withOptions({ "generated-project": false }),
    );

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/host-needs-project" });
    expect(result.outputs).toEqual({});
  });

  it("rejects a host project holding files generated into the output folder", async () => {
    const diagnostics = await EmitterTester.diagnose(
      service,
      withOptions({
        "emitter-output-dir": "/server/Acme.Widgets.Api/Contracts",
        "host-output-dir": "/server",
        "generated-folder": false,
      }),
    );

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/generated-inside-host" });
  });

  it("rejects a host folder inside the generated output", async () => {
    const diagnostics = await EmitterTester.diagnose(
      service,
      withOptions({
        "emitter-output-dir": "/out",
        "host-output-dir": "/out/server",
      }),
    );

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/host-inside-generated" });
  });

  it("allows a host folder beside the generated output", async () => {
    const diagnostics = await EmitterTester.diagnose(
      service,
      withOptions({ "emitter-output-dir": "/out", "host-output-dir": "/out-server" }),
    );

    expectDiagnosticEmpty(diagnostics);
  });

  it("warns about host options when the host is not scaffolded", async () => {
    const [result, diagnostics] = await EmitterTester.compileAndDiagnose(
      service,
      withOptions({
        "scaffold-host": false,
        "scaffold-tests": true,
        mocks: true,
        "host-output-dir": "/server",
      }),
    );

    const warning = {
      code: "sheridan-typespec-aspnet/requires-host",
      severity: "warning" as const,
    };
    expectDiagnostics(diagnostics, [warning, warning, warning]);
    expect(Object.keys(result.outputs).some((p) => p.endsWith("Serialization/Converters.cs"))).toBe(
      true,
    );
  });

  it("accepts scaffold-host false on its own", async () => {
    const diagnostics = await EmitterTester.diagnose(
      service,
      withOptions({ "scaffold-host": false }),
    );

    expectDiagnosticEmpty(diagnostics);
  });
});

describe("skip-format", () => {
  const warning = {
    code: "sheridan-typespec-aspnet/deprecated-option",
    severity: "warning" as const,
    message: /"skip-format" is deprecated: it has no effect, and is removed in 2\.0/,
  };

  it.each([true, false])("is accepted as %s, with a warning", async (value) => {
    const [result, diagnostics] = await EmitterTester.compileAndDiagnose(
      service,
      withOptions({ "skip-format": value }),
    );
    const [without, none] = await EmitterTester.compileAndDiagnose(service);

    expectDiagnostics(diagnostics, warning);
    expectDiagnosticEmpty(none);
    expect(Object.keys(result.outputs)).not.toEqual([]);
    expect(result.outputs).toEqual(without.outputs);
  });

  it("is reported when the host is not scaffolded", async () => {
    const diagnostics = await EmitterTester.diagnose(
      service,
      withOptions({ "scaffold-host": false, "skip-format": true }),
    );

    expectDiagnostics(diagnostics, warning);
  });

  it("is still checked", async () => {
    const diagnostics = await EmitterTester.diagnose(
      service,
      withOptions({ "skip-format": "yes" }),
    );

    expectDiagnostics(diagnostics, { code: "invalid-schema" });
  });
});

describe("isInside", () => {
  it.each([
    ["/a/out", "/a/out", true],
    ["/a/out", "/a/out/server", true],
    ["/a/out", "/a/OUT/server", true],
    ["/a/out", "/a/out/..server", true],
    ["/a/out", "/a/out-server", false],
    ["/a/out/gen", "/a/out", false],
    ["C:/out", "c:/out/server", true],
    ["C:/out", "D:/out/server", false],
  ])("%s contains %s: %s", (folder, path, expected) => {
    expect(isInside(folder, path)).toBe(expected);
  });
});
