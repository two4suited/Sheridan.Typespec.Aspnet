import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

const service = "@service namespace Demo; model Widget { name: string; }";

async function emit(code: string, style = "controllers") {
  const tester = HttpTester.emit("sheridan-typespec-aspnet", { style });
  const [{ outputs }, diagnostics] = await tester.compileAndDiagnose(`${service} ${code}`);
  const found = diagnostics.map((d) => d.code.replace("sheridan-typespec-aspnet/", ""));
  return { outputs, found };
}

const widgets = `
  @route("/orgs/{org}/widgets") interface Widgets {
    @get list(@path org: string, @query take: int32): Widget[];
    @route("/{id}") @get read(@path org: string, @path id: string): Widget | {
      @statusCode status: 404;
    };
    @post create(@path org: string, @body body: Widget): { @statusCode status: 201; @header location: url };
  }
`;

describe("controllers", () => {
  it("writes a controller that calls the injected service", async () => {
    const { outputs, found } = await emit(widgets);

    expect(found).toEqual([]);
    await expect(getFile(outputs, "WidgetsController.cs")).toMatchFileSnapshot(
      "snapshots/WidgetsController.cs",
    );
    const setup = getFile(outputs, "DemoApiExtensions.cs");
    expect(setup).toContain("AddControllers(services)");
    expect(setup).toContain("MapControllers(app);");
    expect(setup).toContain("AddValidation");
    expect(setup).not.toContain("MvcOptions");
    // Never called, so that validation knows the types of the bodies.
    expect(getFile(outputs, "WidgetsController.cs")).toContain("void DescribeToValidation(");
    expect(Object.keys(outputs).some((path) => path.endsWith("Endpoints.cs"))).toBe(false);
  });

  it("declares every response on its action", async () => {
    const { outputs } = await emit(`
      @error model Problem { message: string; }
      interface Parts {
        @get read(): Widget | { @statusCode status: 404 } | Problem;
      }
    `);

    const written = getFile(outputs, "PartsController.cs");
    expect(written).toContain("ProducesErrorResponseTypeAttribute(typeof(void))");
    expect(written).toContain(
      'ProducesResponseTypeAttribute(typeof(global::Demo.Widget), 200, "application/json")',
    );
    expect(written).toContain("ProducesResponseTypeAttribute(404)]");
    expect(written).toContain("ProducesDefaultResponseTypeAttribute(typeof(global::Demo.Problem))");
  });

  it("documents every content type of a response, and no more for one", async () => {
    const code = `
      interface Parts {
        @get several(): { @header contentType: "application/json" | "application/vnd.demo+json"; @body w: Widget };
        @route("/one") @get one(): { @header contentType: "application/json"; @body w: Widget };
      }
    `;

    const controller = getFile((await emit(code)).outputs, "PartsController.cs");
    expect(controller).toContain(
      'ProducesResponseTypeAttribute(typeof(global::Demo.Widget), 200, "application/json", "application/vnd.demo+json")',
    );
    expect(controller).toContain(
      'ProducesResponseTypeAttribute(typeof(global::Demo.Widget), 200, "application/json")]',
    );
    const minimal = getFile((await emit(code, "minimal")).outputs, "Documentation/OpenApi.cs");
    expect(minimal).toBeDefined();
    const endpoints = Object.entries((await emit(code, "minimal")).outputs)
      .filter(([path]) => path.endsWith("PartsEndpoints.cs"))
      .map(([, text]) => text)
      .join("");
    expect(endpoints).toContain(
      'ProducesResponseTypeMetadata(200, typeof(global::Demo.Widget), new string[] { "application/json", "application/vnd.demo+json" })',
    );
    expect(endpoints).toContain(
      'ContentTypes: new string[] { "application/json", "application/vnd.demo+json" }',
    );
    expect(endpoints.match(/ContentTypes: new string/g)).toHaveLength(1);
  });

  it("changes no service interface or model", async () => {
    const minimal = (await emit(widgets, "minimal")).outputs;
    const controllers = (await emit(widgets)).outputs;
    // What serves HTTP differs; everything a service is written against does not.
    const serving =
      /(Endpoints|Controller|ApiExtensions|ActionResults|ActionBinding|OpenApi)\.cs$|\.csproj$|generated-files|manifest/i;
    const kept = (outputs: Record<string, string>) =>
      Object.fromEntries(Object.entries(outputs).filter(([path]) => !serving.test(path)));

    expect(Object.keys(kept(controllers))).toContain("Demo.Generated/IWidgetsService.cs");
    expect(kept(controllers)).toEqual(kept(minimal));
  });

  it("tells OpenAPI of each action what an endpoint would be told", async () => {
    const { outputs } = await emit(widgets);

    const written = getFile(outputs, "WidgetsController.cs");
    expect(written).toContain("[global::Demo.WidgetsController.DocumentationAttribute]");
    expect(written).toContain('EndpointNameMetadata("Widgets_list")');
    expect(written).toContain('TagsAttribute("Widgets")');
    expect(written).toContain("Documentation.DocumentedOperation(");
    expect(getFile(outputs, "DemoApiExtensions.cs")).toContain("MapOpenApi(app);");
    expect(Object.keys(outputs)).toContain("Demo.Generated/Documentation/OpenApi.cs");
  });

  it("describes nothing to OpenAPI when it is turned off", async () => {
    const tester = HttpTester.emit("sheridan-typespec-aspnet", {
      style: "controllers",
      openapi: false,
    });
    const [{ outputs }] = await tester.compileAndDiagnose(`${service} ${widgets}`);

    expect(getFile(outputs, "WidgetsController.cs")).not.toContain("DocumentedOperation");
    expect(getFile(outputs, "DemoApiExtensions.cs")).not.toContain("OpenApi");
    expect(getFile(outputs, "Demo.Generated.csproj")).not.toContain("PackageReference");
  });

  it("renames a route parameter that MVC reserves, and escapes square brackets", async () => {
    const { outputs, found } = await emit(
      'interface Parts { @route("/[all]/{action}") @get read(@path action: string): void; }',
    );

    expect(found).toEqual([]);
    const written = getFile(outputs, "PartsController.cs");
    expect(written).toContain('"[[all]]/{_action}"');
    expect(written).toContain('FromRouteAttribute(Name = "_action")');
  });

  it("renames a reserved parameter to a name no other has", async () => {
    const { outputs } = await emit(`
      @route("/a/{action}") interface Parts {
        @route("/{_action}") @get read(@path action: string, @path _action: string): void;
      }
    `);

    const written = getFile(outputs, "PartsController.cs");
    // The only route of the group, so all of it is the controller's.
    expect(written).toContain('RouteAttribute("a/{__action}/{_action}")');
    expect(written).toContain('FromRouteAttribute(Name = "__action")');
    expect(written).toContain('FromRouteAttribute(Name = "_action")');
  });

  it("marks actions sharing a route with what tells them apart", async () => {
    const { outputs, found } = await emit(`
      @route("/s") interface Shared {
        @sharedRoute @get a(@query kind: "a"): void;
        @sharedRoute @get b(@query kind: "b"): void;
        @sharedRoute @post c(@header contentType: "text/plain", @body body: string): void;
        @sharedRoute @post d(@header contentType: "application/json", @body body: Widget): void;
      }
    `);

    expect(found).toEqual([]);
    const written = getFile(outputs, "SharedController.cs");
    expect(written).toContain('RequiresValueAttribute(false, "kind", "a", false)');
    expect(written).toContain('RequiresContentTypeAttribute("text/plain")');
    expect(written).toContain('ConsumesAttribute("text/plain", "application/json")');
    expect(getFile(outputs, "Routing/RequestSelector.cs")).toContain(
      "class RequiresValueAttribute",
    );
  });

  it("turns form and XML bodies into JSON before MVC binds them", async () => {
    const { outputs, found } = await emit(`
      interface Parts {
        @post send(
          @header contentType: "application/json" | "application/x-www-form-urlencoded",
          @body body: Widget,
        ): void;
      }
    `);

    expect(found).toEqual([]);
    const written = getFile(outputs, "PartsController.cs");
    expect(written).toContain(
      'ConsumesAttribute("application/json", "application/x-www-form-urlencoded")',
    );
    expect(written).toMatch(
      /BodyFormats\.ReadAttribute\("Shape\d+", "application\/x-www-form-urlencoded"\)/,
    );
    const formats = getFile(outputs, "Requests/BodyFormats.cs");
    expect(formats).toContain("IAsyncResourceFilter");
    expect(formats).not.toContain("IEndpointConventionBuilder");
  });
});
