import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

const styles = ["minimal", "controllers"];

/** The file that handles the operations of `interface Bodies`, in either style. */
async function handlers(code: string, style: string, options: Record<string, unknown> = {}) {
  const tester = HttpTester.emit("sheridan-typespec-aspnet", { style, ...options });
  const { outputs } = await tester.compile(`@service namespace Demo; ${code}`);
  const file = style === "controllers" ? "BodiesController.cs" : "BodiesEndpoints.cs";
  return getFile(outputs, file);
}

const held = (type: string, converter: string, wire: string) =>
  `global::Demo.Serialization.EncodedBody<${type}, global::Demo.Serialization.${converter}, ${wire}>`;

describe.each(styles)("bodies that are not models, in the %s style", (style) => {
  const json = `@header contentType: "application/json"`;
  const text = `@header contentType: "text/plain"`;

  it.each([
    [
      "a list of durations",
      `@encode("seconds", int32) scalar S extends duration; interface Bodies { @put op r(@body b: S[]): S[]; }`,
      held("global::System.TimeSpan[]", "WholeSecondsDurationConverter", "int"),
    ],
    [
      "a dictionary of lists of dates",
      `@encode("unixTimestamp", int64) scalar U extends utcDateTime;
       interface Bodies { @put op r(@body b: Record<U[]>): Record<U[]>; }`,
      held(
        "global::System.Collections.Generic.Dictionary<string, global::System.DateTimeOffset[]>",
        "UnixTimestampConverter",
        "long",
      ),
    ],
    [
      "a list of base64url bytes",
      `@encode("base64url") scalar B extends bytes; interface Bodies { @put op r(@body b: B[]): B[]; }`,
      held("byte[][]", "Base64UrlConverter", "string"),
    ],
    [
      "a list of numbers as text",
      `@encode(string) scalar N extends int64; interface Bodies { @put op r(@body b: N[]): N[]; }`,
      held("long[]", "NumberTextConverter<long>", "string"),
    ],
    [
      "a single date",
      `interface Bodies { @put op r(${json}, @body @encode("rfc7231") b: utcDateTime): {
         ${json}; @body @encode("rfc7231") at: utcDateTime;
       }; }`,
      held("global::System.DateTimeOffset", "Rfc7231DateTimeConverter", "string"),
    ],
    [
      "a duration that may be null",
      `interface Bodies { @put op r(${json}, @body @encode("milliseconds", float32) b: duration | null): {
         ${json}; @body @encode("milliseconds", float32) wait: duration | null;
       }; }`,
      held("global::System.TimeSpan?", "MillisecondsDurationConverter", "float"),
    ],
  ])("reads and writes %s as encoded", async (_, code, type) => {
    const written = await handlers(code, style);

    // The request is bound as the type, and its value passed on; the response is sent as it.
    expect(written).toContain(`${type}`);
    expect(written).toMatch(/\bb\??\.Value/);
    expect(written).toContain(`new ${type}(`);
  });

  it.each([
    ["uint8[]", "byte[]"],
    ["(uint8[] | null)[]", "byte[]?[]"],
    ["Record<Small[][]>", "global::System.Collections.Generic.Dictionary<string, byte[][]>"],
  ])("reads and writes %s as lists of numbers", async (spec, type) => {
    const written = await handlers(
      `scalar Small extends uint8; interface Bodies { @put op r(@body b: ${spec}): ${spec}; }`,
      style,
    );

    const numbers = "ArrayItemsConverter<byte, global::Demo.Serialization.ByteConverter>";
    expect(written).toContain(`new ${held(type, numbers, "byte")}(`);
  });

  it("leaves bytes, and a list that .NET writes as numbers, as they are", async () => {
    const spec = "interface Bodies { @put op r(@body b: bytes[]): bytes[]; }";
    expect(await handlers(spec, style)).not.toContain("EncodedBody");
    expect(
      await handlers("interface Bodies { @put op r(@body b: uint8[]): uint8[]; }", style, {
        "collection-type": "enumerable",
      }),
    ).not.toContain("EncodedBody");
  });

  it("sends a list of uint8 as the bytes it holds when no content type can list numbers", async () => {
    const binary = `@header contentType: "application/octet-stream"`;
    const written = await handlers(
      `interface Bodies { @put op r(${binary}, @body b: uint8[]): { ${binary}; @body b: uint8[] }; }`,
      style,
    );

    expect(written).not.toContain("EncodedBody");
    expect(written).toContain("byte[]");
  });

  it("holds a list by the collection type that is asked for", async () => {
    const written = await handlers(
      `@encode("seconds", int32) scalar S extends duration; interface Bodies { @get op r(): S[]; }`,
      style,
      { "collection-type": "enumerable" },
    );

    expect(written).toContain(
      held(
        "global::System.Collections.Generic.IEnumerable<global::System.TimeSpan>",
        "WholeSecondsDurationConverter",
        "int",
      ),
    );
  });

  it("leaves the constraints of a body to ASP.NET Core's validation", async () => {
    const written = await handlers(
      `@encode("seconds", int32) scalar S extends duration;
       interface Bodies { @put op r(@body @minItems(1) b: S[]): void; }`,
      style,
    );

    expect(written).toMatch(/Validation\.ItemCount\(1, 2147483647\)\].*EncodedBody<.*> b\b/);
    expect(written).not.toContain("Parameters.Check<");
  });

  it("reads and writes a text body as encoded", async () => {
    const written = await handlers(
      `interface Bodies { @put op r(${text}, @body @encode("seconds", int32) b: duration): {
         ${text}; @body @encode("seconds", int32) wait: duration;
       }; }`,
      style,
    );

    const converter = "global::Demo.Serialization.WholeSecondsDurationConverter";
    expect(written).toContain(`Value<global::System.TimeSpan, ${converter}>(text, true, "b")`);
    expect(written).toContain(`Write<global::System.TimeSpan, ${converter}>(`);
  });

  it("reads encoded bytes sent as text as text", async () => {
    const written = await handlers(
      `interface Bodies { @put op r(${text}, @body @encode("base64url") b: bytes): {
         ${text}; @body @encode("base64url") blob: bytes;
       }; }`,
      style,
    );

    expect(written).toContain("Parameters.Text(");
    expect(written).not.toContain("Parameters.Bytes(");
    expect(written).not.toContain("BytesHttpResult");
    expect(written).not.toContain("BytesActionResult");
  });

  it.each([
    [
      "raw bytes",
      `interface Bodies { @put op r(@body @encode("base64url") b: bytes): {
         @body @encode("base64url") blob: bytes;
       }; }`,
    ],
    [
      "bytes sent only as XML",
      `interface Bodies { @put op r(@header contentType: "application/xml", @body @encode("base64url") b: bytes): void; }`,
    ],
    [
      "the usual encodings",
      `@encode("ISO8601") scalar S extends duration; interface Bodies { @put op r(@body b: S[]): utcDateTime[]; }`,
    ],
    [
      "models",
      `model M { @encode("seconds", int32) d: duration } interface Bodies { @put op r(@body b: M[]): M; }`,
    ],
  ])("leaves %s as they are", async (_, code) => {
    expect(await handlers(code, style)).not.toContain("EncodedBody");
  });
});
