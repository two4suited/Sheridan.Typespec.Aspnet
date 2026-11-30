import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

async function emit(operations: string, style = "minimal") {
  const tester = HttpTester.emit("sheridan-typespec-aspnet", { style });
  const [{ outputs }] = await tester.compileAndDiagnose(`
    @service namespace Demo;
    model Item { name: string; }
    model CookieKey is ApiKeyAuth<ApiKeyLocation.cookie, "session">;
    interface Parts { ${operations} }
  `);
  return outputs;
}

const routes = {
  form: '@route("/form") @post form(@header contentType: "application/x-www-form-urlencoded", @body item: Item): void;',
  mixed:
    '@route("/mixed") @post mixed(@header contentType: "application/json" | "application/x-www-form-urlencoded", @body item: Item): void;',
  cookie: '@route("/cookie") @useAuth(CookieKey) @get cookie(): void;',
  either: '@route("/either") @useAuth(BearerAuth | CookieKey) @delete either(): void;',
  open: '@route("/open") @useAuth(NoAuth | CookieKey) @post open(): void;',
  json: '@route("/json") @post json(@body item: Item): void;',
  xml: '@route("/xml") @post xml(@header contentType: "application/xml", @body item: Item): void;',
  header:
    '@route("/header") @useAuth(ApiKeyAuth<ApiKeyLocation.header, "x-key">) @post header(): void;',
};

describe("cross-site requests", () => {
  it.each(["form", "mixed", "cookie", "either", "open"] as const)(
    "refuses them to the %s operation",
    async (name) => {
      const outputs = await emit(routes[name]);

      expect(getFile(outputs, "PartsEndpoints.cs")).toContain(
        "global::Demo.Requests.CrossSiteRequests.Protect(endpoint0);",
      );
      expect(getFile(outputs, "DemoApiExtensions.cs")).toContain(
        "global::Demo.Requests.CrossSiteRequests.AddOptions(services);",
      );
      expect(getFile(outputs, "Requests/CrossSiteRequests.cs")).toContain(
        'BindConfiguration("CrossSiteRequests")',
      );
    },
  );

  it("protects only the operations that need it", async () => {
    const outputs = await emit(Object.values(routes).join("\n"));
    const endpoints = getFile(outputs, "PartsEndpoints.cs");

    // The operations are mapped in the order of the spec.
    expect(endpoints.match(/Protect\(endpoint\d\)/g)).toEqual(
      [0, 1, 2, 3, 4].map((index) => `Protect(endpoint${index})`),
    );
  });

  it("wraps the reader of a form, so that a refused body is not read", async () => {
    const endpoints = getFile(await emit(routes.mixed), "PartsEndpoints.cs");

    expect(endpoints.indexOf("CrossSiteRequests.Protect(")).toBeGreaterThan(
      endpoints.indexOf("BodyFormats.Accept("),
    );
  });

  it("generates nothing where no operation needs it", async () => {
    const outputs = await emit(`${routes.json}\n${routes.xml}\n${routes.header}`);

    expect(Object.keys(outputs).some((path) => path.endsWith("CrossSiteRequests.cs"))).toBe(false);
    expect(getFile(outputs, "DemoApiExtensions.cs")).not.toContain("CrossSite");
    expect(getFile(outputs, "PartsEndpoints.cs")).not.toContain("CrossSite");
  });

  it("filters the actions of a controller", async () => {
    const outputs = await emit(`${routes.form}\n${routes.json}`, "controllers");

    expect(getFile(outputs, "PartsController.cs").match(/RefuseCrossSiteAttribute/g)).toHaveLength(
      1,
    );
    const generated = getFile(outputs, "Requests/CrossSiteRequests.cs");
    expect(generated).toContain("class RefuseCrossSiteAttribute : Attribute, IAuthorizationFilter");
    expect(generated).not.toContain("IEndpointConventionBuilder");
  });
});
