import type { EmitContext } from "@typespec/compiler";
import { expectDiagnosticEmpty, expectDiagnostics } from "@typespec/compiler/testing";
import { describe, expect, it } from "vitest";
import { resolveOptions } from "../dist/src/options.js";
import type { AspNetEmitterOptions } from "../src/lib.js";
import { EmitterTester, Tester } from "./tester.js";

const service = "@service namespace Acme.Widgets;";

function withOptions(options: Record<string, unknown>) {
  return { compilerOptions: { options: { "typespec-aspnet": options } } };
}

/** Resolves options against a compiled spec, with a fixed output folder. */
async function resolve(options: AspNetEmitterOptions, code = service) {
  const { program } = await Tester.compile(code);
  return resolveOptions({
    program,
    options,
    emitterOutputDir: "/project/tsp-output/typespec-aspnet",
  } as EmitContext<AspNetEmitterOptions>);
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
      openapi: true,
      collectionType: "array",
      skipFormat: false,
    });
    expect(resolved.hostOutputDir.endsWith("/server")).toBe(true);
  });

  it("lets the root namespace follow the project name", async () => {
    const resolved = await resolve({ "project-name": "Shop" });

    expect(resolved).toMatchObject({ projectName: "Shop", rootNamespace: "Shop" });
  });

  it("keeps an explicit root namespace", async () => {
    const resolved = await resolve({ "project-name": "Shop", "root-namespace": "Contoso.Shop" });

    expect(resolved.rootNamespace).toBe("Contoso.Shop");
  });

  it.each([
    ["no service", "namespace Demo;"],
    ["two services", "@service namespace A {} @service namespace B {}"],
  ])("leaves the name undefined with %s", async (_, code) => {
    const resolved = await resolve({}, code);

    expect(resolved.projectName).toBeUndefined();
  });
});

describe("option validation", () => {
  it.each([
    ["style", "mvc"],
    ["collection-type", "list"],
    ["mocks", "yes"],
    ["host-output-dir", "relative/folder"],
  ])("rejects %s = %s", async (option, value) => {
    const diagnostics = await EmitterTester.diagnose(service, withOptions({ [option]: value }));

    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics.every((d) => d.severity === "error")).toBe(true);
  });

  it.each(["project-name", "root-namespace"])("rejects a bad %s", async (option) => {
    for (const value of ["", "1Shop", "Acme..Widgets", "Acme-Widgets", "../Shop"]) {
      const [result, diagnostics] = await EmitterTester.compileAndDiagnose(
        service,
        withOptions({ [option]: value }),
      );

      expectDiagnostics(diagnostics, { code: "typespec-aspnet/invalid-name" });
      expect(result.outputs).toEqual({});
    }
  });

  it("accepts a dotted name with non-ASCII letters", async () => {
    const diagnostics = await EmitterTester.diagnose(
      service,
      withOptions({ "project-name": "Företag.Widgets_2" }),
    );

    expectDiagnosticEmpty(diagnostics);
  });

  it("rejects a host folder inside the generated output", async () => {
    const diagnostics = await EmitterTester.diagnose(
      service,
      withOptions({
        "emitter-output-dir": "/out",
        "host-output-dir": "/out/server",
      }),
    );

    expectDiagnostics(diagnostics, { code: "typespec-aspnet/host-inside-generated" });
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

    const warning = { code: "typespec-aspnet/requires-host", severity: "warning" as const };
    expectDiagnostics(diagnostics, [warning, warning, warning]);
    expect(Object.keys(result.outputs)).toEqual(["Placeholder.cs"]);
  });

  it("accepts scaffold-host false on its own", async () => {
    const diagnostics = await EmitterTester.diagnose(
      service,
      withOptions({ "scaffold-host": false }),
    );

    expectDiagnosticEmpty(diagnostics);
  });
});
