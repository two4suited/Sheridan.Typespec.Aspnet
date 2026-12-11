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
    expect(getFile(outputs, "Demo.Generated.csproj")).toContain(
      'Microsoft.Bcl.Cryptography" Version="11.0.1"',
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
    expect(getFile(outputs, "Demo.Generated.csproj")).not.toContain("Microsoft.Bcl.Cryptography");
  });

  it("has a host judge the credentials of another HTTP scheme", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`
      @service namespace Demo;
      model SharedAccessKey { type: AuthType.http; scheme: "SharedAccessKey"; }
      interface Parts { @useAuth(SharedAccessKey) @get read(): void; }
    `);

    expect(diagnostics).toEqual([]);
    expect(getFile(outputs, "Authentication/AuthenticationSetup.cs")).toContain(
      'options.HttpScheme = "SharedAccessKey";',
    );
    expect(getFile(outputs, "Authentication/Validators.cs")).toContain(
      "ValidateAsync(\n        string credentials,",
    );
    expect(getFile(outputs, "DemoApiExtensions.cs")).toContain("ISharedAccessKeyValidator");
  });

  it.each([
    ["", "an empty name"],
    ["Shared Key", "a name with a space"],
    ["a<b", "a name with a bracket"],
  ])("refuses the HTTP scheme named %j, %s", async (name) => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`
      @service namespace Demo;
      model Odd { type: AuthType.http; scheme: "${name}"; }
      interface Parts { @useAuth(Odd) @get read(): void; }
    `);

    expect(diagnostics.map((d) => d.code)).toContain(
      "sheridan-typespec-aspnet/unsupported-authentication",
    );
    expect(diagnostics.map((d) => d.message).join()).toContain("not a valid scheme name");
    expect(outputs).toEqual({});
  });

  it("gives each of two custom schemes its own handler as alternatives", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`
      @service namespace Demo;
      model KeyA { type: AuthType.http; scheme: "KeyA"; }
      model KeyB { type: AuthType.http; scheme: "KeyB"; }
      interface Parts { @useAuth(KeyA | KeyB) @get read(): void; }
    `);

    expect(diagnostics).toEqual([]);
    const setup = getFile(outputs, "Authentication/AuthenticationSetup.cs");
    expect(setup.match(/builder\.AddScheme<HttpOptions, HttpHandler>/g)).toHaveLength(2);
    expect(setup).toContain('options.HttpScheme = "KeyA";');
    expect(setup).toContain('options.HttpScheme = "KeyB";');
  });

  it("refuses a custom scheme required with an API key in the Authorization header", async () => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(`
      @service namespace Demo;
      model Key { type: AuthType.http; scheme: "Key"; }
      interface Parts {
        @useAuth([Key, ApiKeyAuth<ApiKeyLocation.header, "Authorization">]) @get read(): void;
      }
    `);

    expect(diagnostics.map((d) => d.code)).toContain(
      "sheridan-typespec-aspnet/unsupported-authentication",
    );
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

  describe.each(["minimal", "controllers"] as const)("of several services, %s", (style) => {
    const services = async (code: string) => {
      const [{ outputs }, diagnostics] = await HttpTester.emit("sheridan-typespec-aspnet", {
        "project-name": "Both",
        style,
      }).compileAndDiagnose(code);
      expect(diagnostics).toEqual([]);
      return outputs;
    };

    it("lets a host give each its own handlers for the schemes they share", async () => {
      const outputs = await services(`
        model Key is ApiKeyAuth<ApiKeyLocation.header, "x-key">;
        @service @useAuth(BearerAuth | Key) namespace One {
          @route("/one") op read(): void;
          @route("/own") @useAuth(BasicAuth) op own(): void;
        }
        @service @useAuth(BearerAuth | Key) namespace Two.Inner {
          @route("/two") op read(): void;
        }
      `);

      expect(getFile(outputs, "BothApiExtensions.cs")).toContain("SeparateBothAuthentication(");
      const setup = getFile(outputs, "Authentication/AuthenticationSetup.cs");
      expect(setup).toContain('builder.AddJwtBearer("One.BearerAuth"');
      expect(setup).toContain('builder.AddJwtBearer("Two.Inner.BearerAuth"');
      expect(setup).toContain('GetRequiredKeyedService<IKeyValidator>("Two.Inner.Key")');
      expect(setup).toContain('"Name one of: One, Two.Inner."');
      // A scheme no other service names is that service's own already.
      expect(setup).not.toContain("One.BasicAuth");
      const policies = getFile(outputs, "Authorization/Policies.cs");
      expect(policies).toContain('Own(separated, "One", [[new("BearerAuth", [])]');
      expect(policies).toContain('Own(separated, "Two.Inner", ');
    });

    it("lets a host separate a custom HTTP scheme that services share", async () => {
      const outputs = await services(`
        model SharedAccessKey { type: AuthType.http; scheme: "SharedAccessKey"; }
        @service @useAuth(SharedAccessKey) namespace One { @route("/one") op read(): void; }
        @service @useAuth(SharedAccessKey) namespace Two { @route("/two") op read(): void; }
      `);

      const setup = getFile(outputs, "Authentication/AuthenticationSetup.cs");
      expect(setup).toContain('builder.AddScheme<HttpOptions, HttpHandler>("One.SharedAccessKey"');
      expect(setup).toContain('builder.AddScheme<HttpOptions, HttpHandler>("Two.SharedAccessKey"');
      expect(setup).toContain(
        'GetRequiredKeyedService<ISharedAccessKeyValidator>("Two.SharedAccessKey")',
      );
      expect(setup).toContain('(typeof(ISharedAccessKeyValidator), "One.SharedAccessKey")');
    });

    it("checks the validators of a separated service at startup", async () => {
      const outputs = await services(`
        @service @useAuth(BasicAuth) namespace One { @route("/one") op read(): void; }
        @service @useAuth(BasicAuth) namespace Two { @route("/two") op read(): void; }
      `);

      expect(getFile(outputs, "BothApiExtensions.cs")).toContain("RequireConfiguration(");
      expect(getFile(outputs, "Authentication/AuthenticationSetup.cs")).toContain(
        "RequireOwnValidators(provider);",
      );
    });

    it("offers nothing where no scheme is shared", async () => {
      const outputs = await services(`
        @service @useAuth(BearerAuth) namespace One { @route("/one") op read(): void; }
        @service @useAuth(BasicAuth) namespace Two { @route("/two") op read(): void; }
      `);

      expect(Object.values(outputs).join()).not.toContain("Separate");
    });
  });

  // The versions of a service are one service, which shares nothing with itself.
  it("offers nothing to a single service", async () => {
    const outputs = await emit("@useAuth(BearerAuth)");

    expect(Object.values(outputs).join()).not.toContain("Separate");
  });

  it.each(["", "@useAuth(NoAuth)"])("adds nothing for %s", async (auth) => {
    const outputs = await emit(auth);

    expect(Object.keys(outputs).join()).not.toContain("Authentication");
    expect(getFile(outputs, "DemoApiExtensions.cs")).not.toContain("AddGeneratedAuthentication");
    expect(getFile(outputs, "Demo.Generated.csproj")).not.toContain("JwtBearer");
    expect(getFile(outputs, "Demo.Generated.csproj")).not.toContain("Microsoft.Bcl.Cryptography");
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
    "@useAuth([BearerAuth, DigestAuth])",
    "@useAuth([BasicAuth, DigestAuth])",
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
