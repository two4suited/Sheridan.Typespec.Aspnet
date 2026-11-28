import { describe, expect, it } from "vitest";
import { collectModel } from "../dist/src/model/collect.js";
import type { ModelDeclaration } from "../dist/src/model/types.js";
import { renderConverters } from "../dist/src/render/shared/converters.js";
import { mapScalar } from "../dist/src/render/shared/scalars.js";
import { HttpTester } from "./tester.js";

describe("mapScalar", () => {
  it.each([
    ["int32", "int"],
    ["safeint", "long"],
    ["numeric", "decimal"],
    ["utcDateTime", "DateTimeOffset"],
    ["url", "Uri"],
  ])("maps %s to %s", (scalar, type) => {
    expect(mapScalar(scalar)).toEqual({ type, attributes: [] });
  });

  it("writes durations as ISO 8601 unless told otherwise", () => {
    expect(mapScalar("duration")?.attributes).toEqual([
      "JsonConverter(typeof(Iso8601DurationConverter))",
    ]);
  });

  it.each([
    ["utcDateTime", "rfc7231", "string", "Rfc7231DateTimeConverter"],
    ["utcDateTime", "unixTimestamp", "int64", "UnixTimestampConverter"],
    ["duration", "seconds", "int32", "WholeSecondsDurationConverter"],
    ["duration", "milliseconds", "float64", "MillisecondsDurationConverter"],
    ["bytes", "base64url", "string", "Base64UrlConverter"],
    ["boolean", undefined, "string", "StringBooleanConverter"],
    ["int64", undefined, "string", "WriteAsString"],
  ])("encodes %s as %s %s with %s", (scalar, name, wireType, expected) => {
    expect(mapScalar(scalar, { name, wireType })?.attributes.join()).toContain(expected);
  });

  it.each([
    ["utcDateTime", "unixTimestamp", "string"],
    ["duration", "seconds", "string"],
    ["string", "custom", "string"],
    ["bytes", "hex", "string"],
  ])("cannot encode %s as %s %s", (scalar, name, wireType) => {
    expect(mapScalar(scalar, { name, wireType })).toBeUndefined();
  });

  it("cannot map an unknown scalar", () => {
    expect([mapScalar("mystery"), mapScalar("toString")]).toEqual([undefined, undefined]);
  });

  it("only names converters that are generated", () => {
    const generated = renderConverters("Demo");
    const durations = ["seconds", "milliseconds"].flatMap((name) =>
      ["int32", "float64"].map((wireType) => mapScalar("duration", { name, wireType })),
    );
    for (const mapped of durations) {
      const name = /typeof\((\w+)\)/.exec(mapped!.attributes[0])![1];
      expect(generated).toContain(`class ${name} `);
    }
  });
});

describe("encodings in the model", () => {
  it("reads @encode from a property or its scalar", async () => {
    const { program } = await HttpTester.compile(`@service namespace Demo;
      @encode("rfc7231") scalar HttpDate extends utcDateTime;
      model Widget {
        made: HttpDate;
        @encode(string) count: int64;
        since: unixTimestamp32;
        plain: int32;
      }
      op read(@header when?: HttpDate): Widget;
    `);
    const model = collectModel(program);
    const widget = [...model.types.values()].find((t) => t.name === "Widget") as ModelDeclaration;

    expect(widget.properties.map((p) => p.encoding)).toEqual([
      { name: "rfc7231", wireType: "string" },
      { wireType: "string" },
      { name: "unixTimestamp", wireType: "int32" },
      undefined,
    ]);
    expect(model.services[0].groups[0].operations[0].parameters[0].encoding).toBeDefined();
  });
});
