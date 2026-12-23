import { expectDiagnostics } from "@typespec/compiler/testing";
import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

const Emitter = HttpTester.emit("sheridan-typespec-aspnet");
const service = "@service @useAuth(NoAuth) namespace Demo;";
const spec = `${service}
  enum Kind { photo, scan }
  model Meta { title: string; }
  model Png extends File<"image/png"> {}
  @route("/uploads") interface Uploads {
    @post create(
      @header contentType: "multipart/form-data",
      @multipartBody parts: {
        name: HttpPart<string>;
        count: HttpPart<int32>;
        kind?: HttpPart<Kind>;
        meta: HttpPart<Meta>;
        picture: HttpPart<Png>;
        tags?: HttpPart<string>[];
        notes: HttpPart<File>[];
      }
    ): void;
  }`;

describe("multipart bodies", () => {
  it("gives a service a record of the parts", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(spec);

    expect(diagnostics).toEqual([]);
    const service = getFile(outputs, "IUploadsService.cs");
    expect(service).toContain("global::Demo.UploadsCreateParts parts");
    const parts = getFile(outputs, "UploadsCreateParts.cs");
    for (const property of [
      'JsonPropertyName("name")]\n    public required string Name { get; init; }',
      "public required int Count { get; init; }",
      "public global::Demo.Kind? Kind { get; init; }",
      "public required global::Demo.Meta Meta { get; init; }",
      "public required global::Demo.FileContent Picture { get; init; }",
      "public string[] Tags { get; init; } = [];",
      "public required global::Demo.FileContent[] Notes { get; init; }",
    ]) {
      expect(parts).toContain(property);
    }
  });

  it("reads the parts from the form, by name, cardinality and content type", async () => {
    const [{ outputs }] = await Emitter.compileAndDiagnose(spec);

    const parts = getFile(outputs, "UploadsCreateParts.cs");
    expect(parts).toContain("internal static class UploadsCreatePartsReader");
    // A part sent as text is read as a parameter is, a model as JSON, a file by its content type.
    expect(parts).toContain('TextsAsync(form, "name", true, false, cancellationToken)');
    expect(parts).toContain('Parameters.Value<int>(part1[0], true, "count")');
    expect(parts).toContain('Json<global::Demo.Meta>(part3[0], "meta")');
    expect(parts).toContain('Files(form, "picture", true, false, new string[] { "image/png" })');
    expect(parts).toContain('Files(form, "notes", true, true,');
    expect(parts).toContain("part2.Length == 0 ? default(global::Demo.Kind?)");
    const helpers = getFile(outputs, "Requests/MultipartParts.cs");
    expect(helpers).toContain("ReadFormAsync");
    expect(helpers).toContain("public static global::Demo.FileContent File(IFormFile file)");
    // The handler reads them, and declares the content type the request must have.
    const routes = getFile(outputs, "UploadsEndpoints.cs");
    expect(routes).toContain("UploadsCreatePartsReader.ReadAsync(");
    expect(routes).toContain("multipart/form-data");
  });

  it("writes no file helper where no part is a file", async () => {
    const [{ outputs }] = await Emitter.compileAndDiagnose(`${service}
      @post op make(
        @header contentType: "multipart/form-data",
        @multipartBody parts: { name: HttpPart<string>; }
      ): void;`);

    expect(getFile(outputs, "Requests/MultipartParts.cs")).not.toContain("FileContent");
    expect(Object.keys(outputs).some((path) => path.endsWith("FileContent.cs"))).toBe(false);
  });

  it("writes nothing for multipart without multipart bodies", async () => {
    const [{ outputs }] = await Emitter.compileAndDiagnose(`${service} op read(): string;`);

    expect(Object.keys(outputs).some((path) => path.endsWith("MultipartParts.cs"))).toBe(false);
  });

  it.each([
    [
      "headers of a part",
      `@multipartBody parts: { name: HttpPart<{ @header("x-id") id: string; @body body: string }>; }`,
      "multipart/form-data",
    ],
    [
      "multipart body sent as multipart/mixed",
      `@multipartBody parts: { name: HttpPart<string>; }`,
      "multipart/mixed",
    ],
  ])("refuses %s", async (_, body, type) => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      @post op make(@header contentType: "${type}", ${body}): void;`);

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/unsupported-type" });
    expect(outputs).toEqual({});
  });

  it("names the record, its reader and its properties apart from the types and parts of the spec", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      model AOnePartsReader { x: string; }
      @route("/b") @get op other(): AOnePartsReader;
      @route("/a") interface A {
        @post one(
          @header contentType: "multipart/form-data",
          @multipartBody parts: { AOneParts: HttpPart<string>; }
        ): void;
      }`);

    expect(diagnostics.some((d) => d.code === "sheridan-typespec-aspnet/name-collision")).toBe(
      true,
    );
    const parts = getFile(outputs, "AOneParts.cs");
    // No property takes the name of the record, and the reader is not the model of the spec.
    expect(parts).toContain("public required string AOneParts2 { get; init; }");
    expect(parts).toContain("internal static class AOnePartsReader2");
  });

  it("reads a scalar with an encoding as a parameter of it is", async () => {
    const [{ outputs }] = await Emitter.compileAndDiagnose(`${service}
      @encode("seconds", int32) scalar Secs extends duration;
      @post op make(
        @header contentType: "multipart/form-data",
        @multipartBody parts: { wait: HttpPart<Secs>; }
      ): void;`);

    expect(getFile(outputs, "DemoMakeParts.cs")).toContain(
      "Parameters.Value<global::System.TimeSpan, global::Demo.Serialization.WholeSecondsDurationConverter>(part0[0], true",
    );
  });

  it("refuses two parts of one name", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      @post op make(
        @header contentType: "multipart/form-data",
        @multipartBody parts: { a: HttpPart<string, #{ name: "x" }>; b: HttpPart<int32, #{ name: "x" }>; }
      ): void;`);

    expect(diagnostics.map((d) => d.code)).toContain("sheridan-typespec-aspnet/unsupported-type");
    expect(outputs).toEqual({});
  });

  it("checks the constraints on the value of a part, naming the part", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      @maxLength(4) scalar Code extends string;
      model Meta { @minValue(1) pages: int32; }
      @post op make(
        @header contentType: "multipart/form-data",
        @multipartBody parts: { code: HttpPart<Code>; meta: HttpPart<Meta>; codes?: HttpPart<Code>[]; }
      ): void;`);

    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const parts = getFile(outputs, "DemoMakeParts.cs");
    expect(parts).toContain(
      'Parameters.Check<string>(global::Demo.Requests.Parameters.Value<string>(part0[0], false, "code"), "code", new global::Demo.Validation.TextLengthAttribute(0, 4))',
    );
    expect(parts).toContain("ModelsWithin");
    expect(parts).toContain('"codes"');
  });

  it("reads the encoded items of a JSON part with the converter of the encoding", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      @encode("seconds", int32) scalar Seconds extends duration;
      @post op make(
        @header contentType: "multipart/form-data",
        @multipartBody parts: { waits: HttpPart<Seconds[]>; maybe: HttpPart<Record<(Seconds | null)[]>>; }
      ): void;`);

    expect(diagnostics).toEqual([]);
    const parts = getFile(outputs, "DemoMakeParts.cs");
    const json = "global::Demo.Serialization";
    const seconds = `${json}.WholeSecondsDurationConverter`;
    const span = "global::System.TimeSpan";
    expect(parts).toContain(`"waits", ${json}.AdditionalJson.With<${seconds}>.Options)`);
    expect(parts).toContain(
      `JsonConverter(typeof(${json}.ArrayItemsConverter<${span}, ${seconds}>))`,
    );
    expect(parts).toContain(
      `ArrayItemsConverter<${span}?, ${json}.NullableItemConverter<${span}, ${seconds}>>`,
    );
  });

  it("decodes a part of bytes that is text in an encoding, and reads any other as sent", async () => {
    const [{ outputs }] = await Emitter.compileAndDiagnose(`${service}
      @encode("base64url") scalar Url extends bytes;
      @post op make(
        @header contentType: "multipart/form-data",
        @multipartBody parts: { one: HttpPart<Url>; more: HttpPart<Url>[]; }
      ): void;
      @route("/raw") @post op raw(
        @header contentType: "multipart/form-data",
        @multipartBody parts: {
          one: HttpPart<{ @header contentType: "application/octet-stream"; @body body: Url }>;
        }
      ): void;`);

    expect(getFile(outputs, "DemoMakeParts.cs")).toContain("Base64UrlConverter");
    expect(getFile(outputs, "DemoMakeParts.cs")).toContain("ArrayItemsConverter<byte[]");
    expect(getFile(outputs, "DemoRawParts.cs")).not.toContain("Base64UrlConverter");
  });

  it("names the types of the parts apart in the context of Native AOT", async () => {
    const tester = HttpTester.emit("sheridan-typespec-aspnet", { aot: true });
    const [{ outputs }] = await tester.compileAndDiagnose(`${service}
      @post op make(
        @header contentType: "multipart/form-data",
        @multipartBody parts: {
          b?: HttpPart<Record<uint8[]>>[];
          g: HttpPart<Record<uint8[][]>>;
        }
      ): void;`);

    const context = getFile(outputs, "Serialization/GeneratedJsonContext.cs");
    expect(context).toContain('Dictionary_string_byteArray_Array")');
    expect(context).toContain('Dictionary_string_byteArrayArray")');
  });

  it("refuses a union with a scalar case", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      model A { a: string; }
      model B { b: string; }
      @post op make(
        @header contentType: "multipart/form-data",
        @multipartBody parts: { mode: HttpPart<"fast">; shape: HttpPart<A | B>; }
      ): void;
      @route("/x") @post op other(
        @header contentType: "multipart/form-data",
        @multipartBody parts: { shape: HttpPart<A | string>; }
      ): void;`);

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/unsupported-type" });
    expect(outputs).toEqual({});
  });

  it("generates a literal and a union of models", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      model A { a: string; }
      model B { b: string; }
      @post op make(
        @header contentType: "multipart/form-data",
        @multipartBody parts: { mode: HttpPart<"fast">; shape: HttpPart<A | B>; }
      ): void;`);

    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(getFile(outputs, "DemoMakeParts.cs")).toContain("MultipartParts.Json<");
  });
});
