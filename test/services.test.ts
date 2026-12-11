import { expectDiagnostics } from "@typespec/compiler/testing";
import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

const Emitter = HttpTester.emit("sheridan-typespec-aspnet");
const service = "@service namespace Demo; model Widget { name: string; }";

async function emit(code: string) {
  const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`${service} ${code}`);
  const found = diagnostics.map((d) => d.code.replace("sheridan-typespec-aspnet/", ""));
  return { outputs, found };
}

describe("service interfaces", () => {
  it("writes an interface and a result for each operation", async () => {
    const { outputs } = await emit(`
      /** Widgets. */
      @route("/widgets") interface Widgets {
        @get read(@path id: string, @query limit?: int32): Widget | { @statusCode code: 404 };
      }
    `);

    await expect(getFile(outputs, "IWidgetsService.cs")).toMatchFileSnapshot(
      "snapshots/IWidgetsService.cs",
    );
    await expect(getFile(outputs, "WidgetsReadResult.cs")).toMatchFileSnapshot(
      "snapshots/WidgetsReadResult.cs",
    );
  });

  it.each([
    ["op read(): Widget;", "IDemoService.cs"],
    ["namespace Parts { op read(): Widget; }", "IPartsService.cs"],
  ])("names the interface of %s after its namespace", async (code, file) => {
    const { outputs } = await emit(code);

    expect(Object.keys(outputs).some((path) => path.endsWith(file))).toBe(true);
  });

  it.each([
    [
      "an interface and a namespace",
      '@route("/a") interface parts { op read(): Widget; } namespace Parts { @route("/b") op list(): Widget; }',
    ],
    [
      "a model and an interface",
      "model IPartsService { a: string; } interface Parts { op read(): IPartsService; }",
    ],
    ["two methods", "interface Parts { @get read(): Widget; @post Read(): Widget; }"],
    [
      "two parameters",
      "interface Parts { read(@query body?: string, @bodyRoot Body: Widget): void; }",
    ],
  ])("reports a name used by %s", async (_, code) => {
    const { outputs, found } = await emit(code);

    expect(found).toContain("name-collision");
    expect(Object.keys(outputs).length).toBeGreaterThan(0);
  });

  it.each([
    ["{ @statusCode code: 200 }", "Ok"],
    ["{ @statusCode code: 218 }", "Status218"],
    ["{ @statusCode @minValue(500) @maxValue(599) code: int32 }", "ServerError"],
    ["{ @statusCode @minValue(500) @maxValue(503) code: int32 }", "Status500To503"],
    ["void", "NoContent"],
  ])("names the case for %s", async (response, name) => {
    const { outputs } = await emit(`op read(): ${response};`);

    expect(getFile(outputs, "DemoReadResult.cs")).toContain(`public sealed record ${name}`);
  });

  it.each([
    'op send(@header contentType: "multipart/form-data", @multipartBody body: { a: HttpPart<string> }): void;',
    'op read(): { @header contentType: "text/event-stream"; @body events: string };',
  ])("writes nothing for %s", async (code) => {
    const [result, diagnostics] = await Emitter.compileAndDiagnose(`${service} ${code}`);

    expectDiagnostics(diagnostics.filter((d) => d.severity === "error").slice(0, 1), [
      { code: "sheridan-typespec-aspnet/unsupported-type" },
    ]);
    expect(result.outputs).toEqual({});
  });

  it("describes every parameter once one is described", async () => {
    const { outputs } = await emit(`
      /** Reads. */
      op read(@path id: string, /** Count. */ @query n?: int32): Widget;
    `);

    const written = getFile(outputs, "IDemoService.cs");
    expect(written).toContain('<param name="id"></param>');
    expect(written).toContain('<param name="n">Count.</param>');
    expect(written).toContain('<param name="cancellationToken"></param>');
  });

  it("uses friendly names, optional bodies and headers to name cases", async () => {
    const { outputs, found } = await emit(`
      @friendlyName("Store") interface Things {
        @friendlyName("fetch") @get read(): { @body body?: Widget } | { @body body: Widget; @header etag: string };
      }
    `);

    const written = getFile(outputs, "StoreFetchResult.cs");
    expect(written).toContain("OkWidget(global::Demo.Widget? Body = null)");
    expect(written).toContain("OkWidgetWithEtag(global::Demo.Widget Body, string Etag)");
    expect(found).not.toContain("name-collision");
    expect(getFile(outputs, "IStoreService.cs")).toContain("FetchAsync(");
  });

  it("writes the request context only with services", async () => {
    const { outputs } = await emit("op read(): Widget;");
    const none = await emit("");

    expect(Object.keys(outputs)).toContain("Demo.Generated/IRequestContext.cs");
    expect(Object.keys(none.outputs)).not.toContain("Demo.Generated/IRequestContext.cs");
  });

  it("writes a way to authorize against a loaded object with the request context", async () => {
    const { outputs } = await emit("op read(): Widget;");

    expect(getFile(outputs, "IRequestContext.cs")).toContain(
      "public interface IResourceAuthorizer",
    );
    expect(getFile(outputs, "Requests/HttpRequestContext.cs")).toContain(
      "services.TryAddScoped<global::Demo.IResourceAuthorizer, HttpResourceAuthorizer>()",
    );
  });
});

describe("pagination", () => {
  const page = "model Page { @pageItems items: Widget[]; @nextLink next?: url; }";

  it("writes link helpers for a spec with a list", async () => {
    const { outputs, found } = await emit(`${page} @list op list(@query skip?: int32): Page;`);

    expect(found).toEqual([]);
    expect(getFile(outputs, "PageLinks.cs")).toContain("public static class PageLinks");
  });

  it("writes none for a spec without one", async () => {
    const { outputs } = await emit("op list(): Widget[];");

    expect(Object.keys(outputs).filter((path) => path.endsWith("PageLinks.cs"))).toEqual([]);
  });

  it("renames a namespace of the spec that has the name of the helpers", async () => {
    const { outputs, found } = await emit(`
      ${page} @list op list(): Page;
      namespace PageLinks { model Thing { a: string; } @route("/t") op t(): Thing; }
    `);

    expect(found).toEqual([]);
    expect(getFile(outputs, "PageLinksTypes/Thing.cs")).toContain("namespace Demo.PageLinksTypes;");
  });

  it("renames a type of the spec that has the name of the helpers", async () => {
    const { outputs, found } = await emit(
      `${page} model PageLinks { a: string; } @list op list(): Page; @route("/l") op links(): PageLinks;`,
    );

    expect(found).toContain("name-collision");
    expect(getFile(outputs, "PageLinksModel.cs")).toContain("record PageLinksModel");
  });
});

describe("files", () => {
  it("takes and gives a file as a stream", async () => {
    const { outputs, found } = await emit("op convert(@bodyRoot source: File): File;");

    expect(found).toEqual([]);
    expect(getFile(outputs, "IDemoService.cs")).toContain("global::Demo.FileContent source,");
    expect(getFile(outputs, "DemoConvertResult.cs")).toContain(
      "record Ok(global::Demo.FileContent Body)",
    );
  });

  it("writes no file types for a spec without files", async () => {
    const { outputs } = await emit("op read(): Widget;");

    expect(Object.keys(outputs).filter((path) => /File(Content|s)\.cs$/.test(path))).toEqual([]);
  });

  it("renames a type of the spec that has the name of the file type", async () => {
    const { found } = await emit(`
      model FileContent { a: string; }
      op convert(@bodyRoot source: File): File;
      @route("/c") op content(): FileContent;
    `);

    expect(found).toContain("name-collision");
  });

  it("refuses a request body limit below zero", async () => {
    const diagnostics = await HttpTester.import("sheridan-typespec-aspnet")
      .using("AspNet")
      .diagnose(`${service} @maxRequestBodySize(-1) op convert(@bodyRoot source: File): void;`);

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/negative-body-size" });
  });
});
