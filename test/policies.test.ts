import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

const Emitter = HttpTester.import("sheridan-typespec-aspnet")
  .using("AspNet")
  .emit("sheridan-typespec-aspnet");

async function emit(code: string) {
  const [{ outputs }] = await Emitter.compileAndDiagnose(`@service namespace Demo; ${code}`);
  return outputs;
}

describe("authorization policies", () => {
  it("writes one for each operation that is not anonymous", async () => {
    const outputs = await emit(`
      @useAuth(BearerAuth) interface Parts {
        @requiresRole("a", "b") @get read(): void;
        @useAuth(NoAuth) @post open(): void;
      }
      @route("/loose") op loose(): void;
    `);

    const written = getFile(outputs, "Authorization/Policies.cs");
    expect(written).toContain(
      'Add(options, "Spec.Demo.Parts.read", [[new("BearerAuth", [])]], [new RoleNeed(["a", "b"])]);',
    );
    // Sign-in is required where the spec says nothing.
    expect(written).toContain('Add(options, "Spec.Demo.loose", [], []);');
    expect(written).not.toContain("Parts.open");
    expect(written).toContain("Named = [];");
    const setup = getFile(outputs, "DemoApiExtensions.cs");
    expect(setup).toContain("AddGeneratedAuthorization(services);");
    expect(setup).toContain("RequirePolicies(app.Services);");
  });

  it("checks that the host declares the policies the spec names", async () => {
    const outputs = await emit('@requiresPolicy("p") @requiresClaim("t") op read(): void;');

    const written = getFile(outputs, "Authorization/Policies.cs");
    expect(written).toContain('Named = ["p"];');
    expect(written).toContain('new ClaimNeed("t", [])');
  });

  it.each(["Spec.Demo.read", "spec.other"])("refuses the reserved policy name %s", async (name) => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(
      `@service namespace Demo; @requiresPolicy("${name}") op read(): void;`,
    );

    expect(diagnostics.map((d) => d.code)).toContain("sheridan-typespec-aspnet/reserved-policy");
    expect(outputs).toEqual({});
  });

  it("writes none when every operation is anonymous", async () => {
    const outputs = await emit("@useAuth(NoAuth) op read(): void;");

    expect(Object.keys(outputs).join()).not.toContain("Policies.cs");
    expect(getFile(outputs, "DemoApiExtensions.cs")).not.toContain("Authorization");
  });
});
