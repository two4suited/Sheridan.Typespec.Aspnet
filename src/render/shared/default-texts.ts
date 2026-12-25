// The C# of a `fromISO` default. The text is read when a model is made, so one that .NET cannot
// read, or would read by the server's time zone, is not written at all.
import { stringLiteral } from "./writer.js";

const invariant = "global::System.Globalization.CultureInfo.InvariantCulture";

const date = String.raw`(\d{4})-(\d{2})-(\d{2})`;
const time = String.raw`(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,7})?)?`;
const offset = String.raw`(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)`;

/** True for a date the calendar has. */
function isDate(year: string, month: string, day: string): boolean {
  const found = new Date(0);
  found.setUTCFullYear(Number(year), Number(month) - 1, Number(day));
  return (
    year !== "0000" &&
    found.getUTCMonth() === Number(month) - 1 &&
    found.getUTCDate() === Number(day)
  );
}

function isPlainDate(text: string): boolean {
  const found = new RegExp(`^${date}$`).exec(text);
  return found !== null && isDate(found[1], found[2], found[3]);
}

function isDateTime(text: string): boolean {
  const found = new RegExp(`^${date}T${time}${offset}$`).exec(text);
  // The first and last years cannot take every offset.
  return found !== null && isDate(found[1], found[2], found[3]) && !/^(0001|9999)/.test(found[1]);
}

// What XmlConvert reads: no weeks, and no number long enough to overflow.
const duration =
  /^-?P(?=\d|T\d)(?:\d{1,4}Y)?(?:\d{1,4}M)?(?:\d{1,5}D)?(?:T(?=\d)(?:\d{1,6}H)?(?:\d{1,6}M)?(?:\d{1,6}(?:\.\d+)?S)?)?$/;

const readers: Record<string, [(text: string) => boolean, (text: string) => string]> = {
  plainDate: [isPlainDate, (text) => `global::System.DateOnly.Parse(${text}, ${invariant})`],
  plainTime: [
    (text) => new RegExp(`^${time}$`).test(text),
    (text) => `global::System.TimeOnly.Parse(${text}, ${invariant})`,
  ],
  utcDateTime: [
    isDateTime,
    (text) => `global::System.DateTimeOffset.Parse(${text}, ${invariant}).ToUniversalTime()`,
  ],
  offsetDateTime: [
    isDateTime,
    (text) => `global::System.DateTimeOffset.Parse(${text}, ${invariant})`,
  ],
  duration: [
    (text) => duration.test(text),
    (text) => `global::System.Xml.XmlConvert.ToTimeSpan(${text})`,
  ],
};

/** The C# that reads the ISO 8601 text of a default of a built-in scalar, or undefined. */
export function parsed(scalar: string | undefined, text: string): string | undefined {
  const reader = readers[scalar ?? ""];
  if (!reader) return undefined;
  const [reads, write] = reader;
  return reads(text) ? write(stringLiteral(text)) : undefined;
}
