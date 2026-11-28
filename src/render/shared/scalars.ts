import type { EncodingModel } from "../../model/types.js";

export interface CSharpScalar {
  /** C# type, written so that it needs no using directive beyond `System`. */
  type: string;
  /** Attributes a JSON property of this type needs, without brackets. */
  attributes: string[];
}

const types: Record<string, string> = {
  string: "string",
  boolean: "bool",
  bytes: "byte[]",
  int8: "sbyte",
  int16: "short",
  int32: "int",
  int64: "long",
  uint8: "byte",
  uint16: "ushort",
  uint32: "uint",
  uint64: "ulong",
  safeint: "long",
  integer: "long",
  numeric: "decimal",
  float: "double",
  float32: "float",
  float64: "double",
  decimal: "decimal",
  decimal128: "decimal",
  plainDate: "DateOnly",
  plainTime: "TimeOnly",
  utcDateTime: "DateTimeOffset",
  offsetDateTime: "DateTimeOffset",
  unixTimestamp32: "DateTimeOffset",
  duration: "TimeSpan",
  url: "Uri",
};

const numbers = new Set(
  Object.keys(types).filter((name) =>
    /^(u?int\d+|safeint|integer|numeric|float\d*|decimal\d*)$/.test(name),
  ),
);

/** Types written with their namespace, so that no generated type can hide them. */
export const systemTypes = new Set(["DateOnly", "DateTimeOffset", "TimeOnly", "TimeSpan", "Uri"]);

const utcConverter = "UtcDateTimeConverter";
const offsetConverter = "OffsetDateTimeConverter";
const converter = (name: string) => `JsonConverter(typeof(${name}))`;
const wholeNumber = (wireType: string) => /^(u?int\d+|safeint|integer)$/.test(wireType);

/** Attributes for an encoding of a built-in scalar, or undefined when it cannot be generated. */
function encodingAttributes(name: string, encoding: EncodingModel): string[] | undefined {
  const { name: format, wireType } = encoding;
  if (numbers.has(name) || name === "boolean") {
    if (wireType !== "string" || format !== undefined) return undefined;
    return name === "boolean"
      ? [converter("StringBooleanConverter")]
      : [
          "JsonNumberHandling(JsonNumberHandling.AllowReadingFromString | JsonNumberHandling.WriteAsString)",
        ];
  }
  switch (name) {
    case "utcDateTime":
    case "offsetDateTime":
    case "unixTimestamp32":
      if (format === "rfc3339" && wireType === "string") {
        return [converter(name === "offsetDateTime" ? offsetConverter : utcConverter)];
      }
      if (format === "rfc7231" && wireType === "string") {
        return [converter("Rfc7231DateTimeConverter")];
      }
      if (format === "unixTimestamp" && wholeNumber(wireType)) {
        const small = wireType === "int32" ? "32" : "";
        return [converter(`UnixTimestamp${small}Converter`)];
      }
      return undefined;
    case "duration": {
      if (format === "ISO8601" && wireType === "string") {
        return [converter("Iso8601DurationConverter")];
      }
      const unit =
        format === "seconds" ? "Seconds" : format === "milliseconds" ? "Milliseconds" : "";
      if (!unit || wireType === "string") return undefined;
      return [converter(`${wholeNumber(wireType) ? "Whole" : ""}${unit}DurationConverter`)];
    }
    case "bytes":
      if (format === "base64" && wireType === "string") return [];
      if (format === "base64url" && wireType === "string") return [converter("Base64UrlConverter")];
      return undefined;
    default:
      return undefined;
  }
}

/** Maps a built-in scalar to C#, or returns undefined when it cannot be generated. */
export function mapScalar(name: string, encoding?: EncodingModel): CSharpScalar | undefined {
  const type = Object.hasOwn(types, name) ? types[name] : undefined;
  if (!type) return undefined;
  // .NET's own formats differ from the spec's: it writes durations as clock times, and reads
  // dates without an offset as local time. So these have a converter even without `@encode`.
  const defaults: Record<string, string> = {
    duration: "ISO8601",
    utcDateTime: "rfc3339",
    offsetDateTime: "rfc3339",
  };
  const effective =
    encoding ??
    (Object.hasOwn(defaults, name) ? { name: defaults[name], wireType: "string" } : undefined);
  if (!effective) return { type, attributes: [] };
  const attributes = encodingAttributes(name, effective);
  return attributes && { type, attributes };
}

const wholeRanges: Record<string, [bigint, bigint, string]> = {
  sbyte: [-(2n ** 7n), 2n ** 7n - 1n, ""],
  short: [-(2n ** 15n), 2n ** 15n - 1n, ""],
  int: [-(2n ** 31n), 2n ** 31n - 1n, ""],
  long: [-(2n ** 63n), 2n ** 63n - 1n, "L"],
  byte: [0n, 2n ** 8n - 1n, ""],
  ushort: [0n, 2n ** 16n - 1n, ""],
  uint: [0n, 2n ** 32n - 1n, "U"],
  ulong: [0n, 2n ** 64n - 1n, "UL"],
};

// The largest magnitudes C# accepts in a literal of each type.
const limits: Record<string, [number, string]> = {
  float: [3.4028234e38, "F"],
  double: [Number.MAX_VALUE, "D"],
  decimal: [7.9e28, "M"],
};

/** A C# literal for a number written in decimal, when it fits the scalar. */
export function numberLiteral(text: string, scalar: string): string | undefined {
  const mapped = mapScalar(scalar)?.type;
  if (!mapped) return undefined;
  if (Object.hasOwn(wholeRanges, mapped)) {
    if (!/^-?\d+$/.test(text)) return undefined;
    const [low, high, suffix] = wholeRanges[mapped];
    const value = BigInt(text);
    return value >= low && value <= high ? `${text}${mapped === "long" ? "" : suffix}` : undefined;
  }
  if (!Object.hasOwn(limits, mapped)) return undefined;
  const [limit, suffix] = limits[mapped];
  const value = Number(text);
  return Number.isFinite(value) && Math.abs(value) <= limit ? `${text}${suffix}` : undefined;
}
