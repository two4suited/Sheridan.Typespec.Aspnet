import { createTester } from "@typespec/compiler/testing";
import { resolvePath } from "@typespec/compiler";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";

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
  model Widget {
    @visibility(Lifecycle.Read) id: string;
    @encodedName("application/json", "display_name") name?: string;
    color: Color;
    size: Size;
    nested: { inner_value: int32 };
  }
  @route("/widgets") interface Widgets {
    @get read(): Widget;
    @post create(@body widget: Widget): Widget;
  }
`;

interface Schema {
  enum?: string[];
  properties?: Record<string, Schema>;
}

describe("agreement with the OpenAPI document", () => {
  it("uses the same property names and enum values", async () => {
    const [{ outputs: document }, { outputs: files }] = await Promise.all([
      OpenApi.compile(spec),
      HttpTester.emit("typespec-aspnet").compile(spec),
    ]);
    const schemas = Object.values(
      JSON.parse(Object.values(document)[0]).components.schemas as Record<string, Schema>,
    );
    const generated = Object.values(files).join("\n");
    const sorted = (values: Iterable<string>) => [...new Set(values)].sort();
    const found = (pattern: RegExp) => sorted([...generated.matchAll(pattern)].map((m) => m[1]));
    const properties = (schema: Schema): string[] =>
      Object.entries(schema.properties ?? {}).flatMap(([name, inner]) => [
        name,
        ...properties(inner),
      ]);

    expect(found(/JsonPropertyName\("([^"]+)"\)/g)).toEqual(sorted(schemas.flatMap(properties)));
    expect(found(/JsonStringEnumMemberName\("([^"]+)"\)/g)).toEqual(
      sorted(schemas.flatMap((schema) => schema.enum ?? [])),
    );
  });
});
