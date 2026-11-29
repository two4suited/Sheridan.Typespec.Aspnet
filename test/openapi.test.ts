import { createTester } from "@typespec/compiler/testing";
import { resolvePath } from "@typespec/compiler";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EmitterTester, HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

const root = resolvePath(fileURLToPath(import.meta.url), "../..");
const OpenApi = createTester(root, {
  libraries: ["@typespec/http", "@typespec/openapi", "@typespec/openapi3"],
})
  .import("@typespec/http", "@typespec/openapi3")
  .using("Http")
  .emit("@typespec/openapi3", { "file-type": "json" });

const spec = `@service namespace Demo;
  enum Color { Red, DarkRed: "dark-red" }
  union Size { "s", "extra large" }
  model Part { part_id: string; }
  model Base { base_value: string; }
  model Widget extends Base {
    @visibility(Lifecycle.Read) id: string;
    @encodedName("application/json", "display_name") name?: string;
    color: Color;
    size: Size;
    parts: Part[];
    nested: { inner_value: int32; deeper: { name: string } };
    list: { item_value: int32 }[];
  }
  @route("/widgets") interface Widgets {
    @get read(): Widget;
    @post create(@body widget: Widget): Widget;
  }
`;

interface Schema {
  enum?: string[];
  items?: Schema;
  readOnly?: boolean;
  properties?: Record<string, Schema>;
}

interface CSharpType {
  /** JSON name to the C# type of the property, without array and nullable marks. */
  properties: Map<string, string>;
  values: string[];
}

/** The records and enums of the generated files, by C# name. */
function csharpTypes(files: string[]): Map<string, CSharpType> {
  const types = new Map<string, CSharpType>();
  for (const file of files) {
    let current: CSharpType | undefined;
    let jsonName: string | undefined;
    for (const line of file.split("\n")) {
      const declared = /^public (?:sealed )?(?:partial )?(?:record|enum) (\w+)/.exec(line);
      if (declared) types.set(declared[1], (current = { properties: new Map(), values: [] }));
      const value = /JsonStringEnumMemberName\("([^"]+)"\)/.exec(line);
      if (value) current!.values.push(value[1]);
      jsonName = /JsonPropertyName\("([^"]+)"\)/.exec(line)?.[1] ?? jsonName;
      const property = /public (?:required )?([^\s(]+) \w+ \{/.exec(line);
      if (property && jsonName) {
        current!.properties.set(jsonName, property[1].replace(/^.*\.|[[\]?]/g, ""));
        jsonName = undefined;
      }
    }
  }
  return types;
}

describe("agreement with the OpenAPI document", () => {
  it("uses the same property names and enum values in each type", async () => {
    const [{ outputs: document }, { outputs: files }] = await Promise.all([
      OpenApi.compile(spec),
      HttpTester.emit("sheridan-typespec-aspnet").compile(spec),
    ]);
    const schemas: Record<string, Schema> = JSON.parse(Object.values(document)[0]).components
      .schemas;
    const types = csharpTypes(
      Object.entries(files)
        .filter(([path]) => !/(Serialization|Validation)\//.test(path))
        .map(([, content]) => content),
    );
    const compared = new Set<string>();

    function compare(schema: Schema, name: string) {
      const type = types.get(name);
      expect(type, name).toBeDefined();
      compared.add(name);
      expect([...type!.values].sort(), name).toEqual([...(schema.enum ?? [])].sort());
      const properties = Object.entries(schema.properties ?? {});
      expect([...type!.properties.keys()].sort(), name).toEqual(
        properties.map(([property]) => property).sort(),
      );
      for (const [property, inner] of properties) {
        const value = inner.items ?? inner;
        // A schema without a name of its own is a type the emitter named.
        if (value.properties) compare(value, type!.properties.get(property)!);
      }
    }
    for (const [name, schema] of Object.entries(schemas)) compare(schema, name);

    // The document marks a read-only property; the emitter leaves it out of a request type.
    const writable = Object.entries(schemas.Widget.properties!).filter(([, p]) => !p.readOnly);
    compare({ properties: Object.fromEntries(writable) }, "WidgetCreate");

    // Nothing was generated that the document does not have.
    expect([...compared].sort()).toEqual([...types.keys()].sort());
  });
});

describe("OpenAPI in the generated server", () => {
  const code = `@service namespace Demo;
    @summary("Reads") op read(@query at?: utcDateTime): string;`;

  async function emit(options: Record<string, unknown>) {
    const [{ outputs }] = await HttpTester.emit(
      "sheridan-typespec-aspnet",
      options,
    ).compileAndDiagnose(code);
    const file = (name: string) => outputs[Object.keys(outputs).find((p) => p.endsWith(name))!];
    return { file };
  }

  it("is set up and described unless turned off", async () => {
    const { file } = await emit({});

    expect(file("Demo.Generated.csproj")).toContain("Microsoft.AspNetCore.OpenApi");
    expect(file("DemoApiExtensions.cs")).toContain("MapOpenApi(app)");
    expect(file("DemoEndpoints.cs")).toContain('WithSummary(endpoint0, "Reads")');
    expect(file("DemoEndpoints.cs")).toContain('DocumentedParameter("at", "query"');
  });

  it("is left out with openapi off, keeping the names of endpoints", async () => {
    const { file } = await emit({ openapi: false });

    expect(file("Demo.Generated.csproj")).not.toContain("OpenApi");
    expect(file("DemoApiExtensions.cs")).not.toContain("OpenApi");
    expect(file("Documentation/OpenApi.cs")).toBeUndefined();
    expect(file("DemoEndpoints.cs")).toContain('WithName(endpoint0, "read")');
    expect(file("DemoEndpoints.cs")).not.toContain("Documented");
  });
});

describe("what a served document is told of an operation", () => {
  const generated = async (code: string) => {
    const { outputs } = await EmitterTester.compile(
      `import "@typespec/http"; using Http; @service namespace Demo; ${code}`,
    );
    return getFile(outputs, "DemoEndpoints.cs");
  };

  it("holds the type and format of an encoded parameter", async () => {
    const endpoints = await generated(`
      @get op read(
        @query @encode("seconds", int32) wait?: duration,
        @query @encode("seconds", integer) whole?: duration,
        @query @encode("milliseconds", float) part?: duration,
        @header since: utcDateTime,
      ): void;`);

    expect(endpoints).toContain('Encoded: "integer int32"');
    expect(endpoints).toContain('Encoded: "integer seconds"');
    expect(endpoints).toContain('Encoded: "number milliseconds"');
    expect(endpoints).toContain('Encoded: "string http-date"');
  });

  it("holds a large number as a number", async () => {
    const endpoints = await generated(
      `@get op read(@query size?: int64 = 9007199254740993): void;`,
    );

    expect(endpoints).toContain('Default: "9007199254740993"');
  });

  it("holds a default as JSON, escaped for C#", async () => {
    const endpoints = await generated(`@get op read(@query text?: string = "a\\"b\\\\c"): void;`);

    expect(endpoints).toContain('Default: "\\"a\\\\\\"b\\\\\\\\c\\""');
  });
});

describe("the schemes of a served document", () => {
  const document = async (code: string) => {
    const [{ outputs }, diagnostics] = await EmitterTester.compileAndDiagnose(
      `import "@typespec/http"; using Http; ${code}`,
      // A spec of several services has to be named.
      { compilerOptions: { options: { "sheridan-typespec-aspnet": { "project-name": "Demo" } } } },
    );
    return {
      text: getFile(outputs, "Documentation/OpenApi.cs"),
      codes: diagnostics.map(({ code }) => code.split("/")[1]),
    };
  };
  const flow = (scope: string, token: string) =>
    `{ type: OAuth2FlowType.clientCredentials; tokenUrl: "${token}"; scopes: ["${scope}"]; }`;

  it("holds the scopes of every service that shares one", async () => {
    const { text, codes } = await document(`
      @service namespace A { @useAuth(OAuth2Auth<[${flow("a", "https://t")}]>) @route("/a") op a(): void; }
      @service namespace B { @useAuth(OAuth2Auth<[${flow("b", "https://t")}]>) @route("/b") op b(): void; }`);

    expect(text).toContain('["b"] = ""');
    expect(text).toContain('["a"] = ""');
    expect(codes).not.toContain("scheme-documented-once");
  });

  it("warns where services declare one differently", async () => {
    const { codes } = await document(`
      @service namespace A { @useAuth(OAuth2Auth<[${flow("a", "https://one")}]>) @route("/a") op a(): void; }
      @service namespace B { @useAuth(OAuth2Auth<[${flow("b", "https://two")}]>) @route("/b") op b(): void; }`);

    expect(codes).toContain("scheme-documented-once");
  });
});
