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

  it.each([
    [
      '@useAuth(ApiKeyAuth<ApiKeyLocation.header, "x-key">)',
      "ApiKeyAuth",
      "builder.AddScheme<ApiKeyOptions",
    ],
    ["@useAuth(BasicAuth)", "BasicAuth", "builder.AddScheme<BasicOptions"],
  ])("has a host judge the credentials of %s", async (auth, name, added) => {
    const outputs = await emit(auth);

    expect(getFile(outputs, "Authentication/AuthenticationSetup.cs")).toContain(added);
    expect(getFile(outputs, "Authentication/Validators.cs")).toContain(
      `public interface I${name}Validator`,
    );
    const setup = getFile(outputs, "DemoApiExtensions.cs");
    // A host without a validator does not start.
    expect(setup).toContain(`I${name}Validator`);
    expect(setup).not.toContain("RequireConfiguration");
    expect(getFile(outputs, "Demo.Generated.csproj")).not.toContain("JwtBearer");
  });

  it.each([
    '@useAuth(ApiKeyAuth<ApiKeyLocation.header, "a"> | ApiKeyAuth<ApiKeyLocation.header, "b">)',
    "@useAuth(BearerAuth | bearerauth)",
  ])("refuses schemes it cannot tell apart by name: %s", async (auth) => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(`
      @service namespace Demo;
      model bearerauth is BearerAuth;
      ${auth} interface Parts { @get read(): void; }
    `);

    expect(diagnostics.map((d) => d.code)).toContain("sheridan-typespec-aspnet/duplicate-scheme");
  });

  it("refuses one name for different schemes of two services", async () => {
    const [, diagnostics] = await HttpTester.emit("sheridan-typespec-aspnet", {
      "project-name": "Both",
    }).compileAndDiagnose(`
      @service namespace One {
        model Key is ApiKeyAuth<ApiKeyLocation.header, "x-one">;
        @route("/one") @useAuth(Key) op read(): void;
      }
      @service namespace Two {
        model Key is ApiKeyAuth<ApiKeyLocation.query, "two">;
        @route("/two") @useAuth(Key) op read(): void;
      }
    `);

    expect(diagnostics.map((d) => d.code)).toContain("sheridan-typespec-aspnet/duplicate-scheme");
  });

  it.each(["", "@useAuth(NoAuth)"])("adds nothing for %s", async (auth) => {
    const outputs = await emit(auth);

    expect(Object.keys(outputs).join()).not.toContain("Authentication");
    expect(getFile(outputs, "DemoApiExtensions.cs")).not.toContain("AddGeneratedAuthentication");
    expect(getFile(outputs, "Demo.Generated.csproj")).not.toContain("JwtBearer");
  });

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

  it.each([
    "@useAuth(DigestAuth)",
    "@useAuth(BearerAuth | DigestAuth)",
    "@useAuth([BearerAuth, BasicAuth])",
    '@useAuth([BearerAuth, ApiKeyAuth<ApiKeyLocation.header, "Authorization">])',
    "@useAuth([Upper, Lower])",
    "@useAuth([CookieA, CookieB])",
  ])("refuses what it cannot ask of a caller: %s", async (auth) => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`
      @service namespace Demo;
      model DigestAuth { type: AuthType.http; scheme: "digest"; }
      model Upper is ApiKeyAuth<ApiKeyLocation.header, "X-Key">;
      model Lower is ApiKeyAuth<ApiKeyLocation.header, "x-key">;
      model CookieA is ApiKeyAuth<ApiKeyLocation.cookie, "sid">;
      model CookieB is ApiKeyAuth<ApiKeyLocation.cookie, "SID">;
      interface Parts { ${auth} @get read(): void; }
    `);

    expect(diagnostics.map((d) => d.code)).toContain(
      "sheridan-typespec-aspnet/unsupported-authentication",
    );
    expect(outputs).toEqual({});
  });

  it.each([
    'BearerAuth | BasicAuth | ApiKeyAuth<ApiKeyLocation.header, "key">',
    '[BearerAuth, ApiKeyAuth<ApiKeyLocation.header, "key">]',
    "NoAuth | DigestAuth",
    "[BearerAuth, BearerAuth]",
  ])("takes @useAuth(%s)", async (auth) => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(`
      @service namespace Demo;
      model DigestAuth { type: AuthType.http; scheme: "digest"; }
      interface Parts { @useAuth(${auth}) @get read(): void; }
    `);

    expect(diagnostics).toEqual([]);
  });
});
