import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

const Emitter = HttpTester.emit("sheridan-typespec-aspnet");

async function emit(auth: string) {
  const [{ outputs }] = await Emitter.compileAndDiagnose(`
    @service ${auth} namespace Demo;
    interface Parts { @get read(): void; }
  `);
  return outputs;
}

describe("authentication", () => {
  it.each([
    "@useAuth(BearerAuth)",
    '@useAuth(OpenIdConnectAuth<"https://login.example.com/.well-known/openid-configuration">)',
    '@useAuth(OAuth2Auth<[{ type: OAuth2FlowType.clientCredentials; tokenUrl: "https://a.example" }]>)',
  ])("sets up a JWT bearer handler for %s", async (auth) => {
    const outputs = await emit(auth);

    expect(getFile(outputs, "Authentication/AuthenticationSetup.cs")).toContain(
      "builder.AddJwtBearer(scheme",
    );
    const setup = getFile(outputs, "DemoApiExtensions.cs");
    expect(setup).toContain("AddGeneratedAuthentication(services);");
    expect(setup).toContain("RequireConfiguration(app.Services);");
    expect(setup).toContain("UseAuthentication(app);");
    expect(getFile(outputs, "Demo.Generated.csproj")).toContain(
      "Microsoft.AspNetCore.Authentication.JwtBearer",
    );
  });

  it.each(["", "@useAuth(NoAuth)", '@useAuth(ApiKeyAuth<ApiKeyLocation.header, "key">)'])(
    "adds nothing for %s",
    async (auth) => {
      const outputs = await emit(auth);

      expect(Object.keys(outputs).join()).not.toContain("Authentication");
      expect(getFile(outputs, "DemoApiExtensions.cs")).not.toContain("Authentication");
      expect(getFile(outputs, "Demo.Generated.csproj")).not.toContain("JwtBearer");
    },
  );

  it.each([
    ["{}", true],
    ['{ "Authentication": { "Schemes": { "bearerauth": {} } } }', false],
  ])("warns of an existing host whose settings are %s: %s", async (settings, warns) => {
    const [, diagnostics] = await Emitter.files({
      "server/Demo.Api/appsettings.json": settings,
    }).compileAndDiagnose(`
      @service @useAuth(BearerAuth) namespace Demo;
      interface Parts { @get read(): void; }
    `);

    expect(diagnostics.some((d) => d.code.endsWith("host-authentication-missing"))).toBe(warns);
  });

  it.each([
    '// A comment\n{ "Authentication:Schemes:BearerAuth": { "Authority": "https://a.example//x", }, }',
    '{ "Authentication": { "Schemes": { "BearerAuth": {} } } /* kept */ }',
  ])("reads settings written as %s", async (settings) => {
    const [, diagnostics] = await Emitter.files({
      "server/Demo.Api/appsettings.json": settings,
    }).compileAndDiagnose(`
      @service @useAuth(BearerAuth) namespace Demo;
      interface Parts { @get read(): void; }
    `);

    expect(diagnostics.map((d) => d.code).join()).not.toContain("host-authentication-missing");
  });

  it("is not silenced by a value spelled like the scheme", async () => {
    const [, diagnostics] = await Emitter.files({
      "server/Demo.Api/appsettings.json": '{ "Other": "BearerAuth" }',
    }).compileAndDiagnose(`
      @service @useAuth(BearerAuth) namespace Demo;
      interface Parts { @get read(): void; }
    `);

    expect(diagnostics.map((d) => d.code).join()).toContain("host-authentication-missing");
  });

  it("refuses schemes that differ only in case", async () => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(`
      @service namespace Demo;
      model bearerauth is BearerAuth;
      @useAuth(BearerAuth | bearerauth) interface Parts { @get read(): void; }
    `);

    expect(diagnostics.map((d) => d.code)).toContain("sheridan-typespec-aspnet/duplicate-scheme");
  });
});
