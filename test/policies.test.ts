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

  it.each(["minimal", "controllers"])(
    "signs in who can be, where anyone may call, in the %s style",
    async (style) => {
      const [{ outputs }] = await HttpTester.import("sheridan-typespec-aspnet")
        .using("AspNet")
        .emit("sheridan-typespec-aspnet", { style }).compileAndDiagnose(`@service namespace Demo;
          model Key is ApiKeyAuth<ApiKeyLocation.header, "x-key">;
          @useAuth(NoAuth | [BearerAuth, Key] | Key) @route("/a") op some(): void;
          @useAuth(NoAuth) @route("/b") op open(): void;`);

      const written = getFile(outputs, "Authorization/SignIn.cs");
      expect(written).toContain(
        '["Demo.some"] = [[new("BearerAuth", []), new("Key", [])], [new("Key", [])]],',
      );
      expect(written).not.toContain("Demo.open");
      const file = getFile(outputs, style === "minimal" ? "DemoEndpoints.cs" : "DemoController.cs");
      expect(file.match(/OffersSignInAttribute\("Demo.some"\)|SignIn\.Offer\(/g)).toHaveLength(1);
      expect(Object.keys(outputs).join()).not.toContain("Policies.cs");
    },
  );

  it.each(["minimal", "controllers"])(
    "checks them as the app starts, however a %s host maps its routes",
    async (style) => {
      const [{ outputs }] = await HttpTester.import("sheridan-typespec-aspnet")
        .using("AspNet")
        .emit("sheridan-typespec-aspnet", { style })
        .compileAndDiagnose("@service namespace Demo; op read(): void;");

      const written = getFile(outputs, "Authorization/Policies.cs");
      expect(written).toContain(
        "global::Microsoft.AspNetCore.Hosting.IStartupFilter, AuthorizationStartupCheck>());",
      );
      expect(written).toContain("AuthorizationSetup.RequirePolicies(app.ApplicationServices);");
    },
  );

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
    expect(getFile(outputs, "DemoApiExtensions.cs")).not.toContain("Auth");
  });

  const routes = `
    @route("/a") @useAuth(BearerAuth) op read(): void;
    @route("/b") @useAuth(NoAuth) op open(): void;
  `;

  it("puts each route under its policy, or says anyone may call it", async () => {
    const written = getFile(await emit(routes), "DemoEndpoints.cs");

    expect(written).toContain(
      'AuthorizationEndpointConventionBuilderExtensions.RequireAuthorization(endpoint0, new string[] { "Spec.Demo.read" });',
    );
    expect(written).toContain("AllowAnonymous(endpoint1);");
  });

  it("does the same with controllers", async () => {
    const [{ outputs }] = await HttpTester.import("sheridan-typespec-aspnet")
      .using("AspNet")
      .emit("sheridan-typespec-aspnet", { style: "controllers" })
      .compileAndDiagnose(`@service namespace Demo; ${routes}`);

    const written = getFile(outputs, "DemoController.cs");
    expect(written).toContain('AuthorizeAttribute(Policy = "Spec.Demo.read")]');
    expect(written).toContain(
      "[global::Microsoft.AspNetCore.Authorization.AllowAnonymousAttribute]",
    );
  });

  it("signs callers in before it authorizes them", async () => {
    const setup = getFile(await emit(routes), "DemoApiExtensions.cs");

    expect(setup.indexOf("UseAuthentication(app)")).toBeGreaterThan(0);
    expect(setup.indexOf("UseAuthorization(app)")).toBeGreaterThan(
      setup.indexOf("UseAuthentication(app)"),
    );
  });

  it("asks for a default scheme only where the spec declares no way to sign in", async () => {
    const without = getFile(await emit("op read(): void;"), "Authorization/Policies.cs");
    const withOne = getFile(await emit(routes), "Authorization/Policies.cs");

    expect(without).toContain('Undeclared = ["Spec.Demo.read"];');
    expect(without).toContain("RequireDefaultScheme(provider);");
    expect(withOne).not.toContain("RequireDefaultScheme");
  });

  it("takes no scheme of the spec for operations that declare none unless the host names it", async () => {
    const mixed = getFile(
      await emit(
        '@route("/a") @useAuth(BearerAuth) op read(): void; @route("/b") op loose(): void;',
      ),
      "Authorization/Policies.cs",
    );
    const alone = getFile(await emit("op read(): void;"), "Authorization/Policies.cs");

    expect(mixed).toContain('Declared = ["BearerAuth"];');
    expect(mixed).toContain("|| Unchosen(provider, authenticate, challenge))");
    expect(alone).not.toContain("Unchosen");
  });
});
