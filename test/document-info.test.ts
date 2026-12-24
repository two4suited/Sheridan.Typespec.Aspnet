import { deepStrictEqual, doesNotMatch, match } from "node:assert";
import { describe, it } from "vitest";
import { resolvePath } from "@typespec/compiler";
import { createTester } from "@typespec/compiler/testing";
import { fileURLToPath } from "node:url";
import type { ApiModel } from "../src/model/types.js";
import { documentedApis } from "../dist/src/render/shared/document-info.js";
import { getFile } from "./utils.js";

const Documented = createTester(resolvePath(fileURLToPath(import.meta.url), "../.."), {
  libraries: ["@typespec/http", "@typespec/openapi", "sheridan-typespec-aspnet"],
})
  .import("@typespec/http", "@typespec/openapi")
  .using("Http", "OpenAPI")
  .emit("sheridan-typespec-aspnet");

const emit = async (code: string) => (await Documented.compile(code)).outputs;

const openApi = async (code: string) => getFile(await emit(code), "Documentation/OpenApi.cs");

describe("what the served document says of the API", () => {
  it("is what the spec says", async () => {
    const written = await openApi(`
      @service(#{ title: "Shop" }) @info(#{ version: "9.9" }) @externalDocs("https://example.com/d")
      @tagMetadata("Things", #{ description: "All the things" })
      namespace Demo;
      @summary("An item") model Item { name: string; }
      @externalDocs("https://example.com/op", "More") @extension("x-probe", #{ a: 1 })
      @get op read(): Item;
    `);

    match(written, /document\.Info\.Title = "Shop";/);
    match(written, /document\.Info\.Version = "9\.9";/);
    match(written, /document\.ExternalDocs = /);
    match(written, /tag0\.Description = "All the things";/);
    match(written, /\[typeof\(global::Demo\.Item\)\] = "An item",/);
    const endpoints = getFile(
      await emit(`@service namespace Demo;
        @externalDocs("https://example.com/op", "More") @extension("x-probe", 1) @get op read(): string;`),
      "DemoEndpoints.cs",
    );
    match(endpoints, /ExternalDocs: new string\[\] \{ "https:\/\/example\.com\/op", "More" \}/);
    match(endpoints, /Extensions: new string\[\] \{ "x-probe", "1" \}/);
  });

  it("is left to ASP.NET Core where the spec says nothing", async () => {
    const written = await openApi(`@service namespace Demo; @get op read(): string;`);

    doesNotMatch(written, /DescribeApi|Titles/);
  });

  it("calls raw bytes sent as text what they are", async () => {
    const outputs = await emit(`
      @service namespace Demo;
      @post op send(@header contentType: "text/plain", @body body: bytes): void;
      @route("/encoded") @get op read(): {
        @header contentType: "text/plain";
        @encode("base64") @body body: bytes;
      };
    `);
    const endpoints = getFile(outputs, "DemoEndpoints.cs");

    match(endpoints, /RawText: new string\[\] \{ "request" \}/);
    doesNotMatch(endpoints, /RawText: new string\[\] \{ "200"/);
  });

  it("reads values of TypeSpec in the x- members of `@info`, its contact and tags", async () => {
    const written = await openApi(`
      @service @info(#{
        \`x-made\`: utcDateTime.fromISO("2020-01-01T00:00:00Z"),
        contact: #{ name: "c", \`x-c\`: 1 },
      })
      namespace Demo;
      @get op read(): string;
    `);

    match(written, /Extend\(document\.Info, "x-made", "\\"2020-01-01T00:00:00Z\\""\);/);
    match(written, /Extend\(document\.Info\.Contact!, "x-c", "1"\);/);
  });

  it.each([
    ["several services", ["", ""], []],
    ["a versioned service", ["v1", "v2"], ["v1", "v2"]],
    ["a service with no version beside a versioned one", ["v1", ""], []],
  ])("is said for %s where one service has the document", (_, versions, expected) => {
    const services = versions.map((value) => ({
      info: { title: "T" },
      groups: [{ operations: [value ? { version: { value } } : {}] }],
      ...(value && { version: { name: value } }),
    }));

    const found = documentedApis({ services } as unknown as ApiModel);

    deepStrictEqual(
      found.map(({ document }) => document),
      expected,
    );
  });
});
