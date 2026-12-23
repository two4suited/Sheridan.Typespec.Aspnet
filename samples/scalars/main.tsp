// Compiled so that the .NET tests in test/dotnet/scalars.Tests can exercise the converters, and
// the bodies below.
import "@typespec/http";

using Http;

@service
@useAuth(NoAuth)
namespace Scalars;

// Bodies that are not models, written as their `@encode` says. The tests send each one and have
// it sent back.
@encode("seconds", int32)
scalar Seconds extends duration;
@encode("unixTimestamp", int64)
scalar Unix extends utcDateTime;
@encode("rfc7231")
scalar HttpDate extends utcDateTime;
@encode("base64url")
scalar UrlBytes extends bytes;
@encode(string)
scalar TextNumber extends int64;
@encode(string)
scalar TextByte extends uint8;
@encode(string)
scalar TextFlag extends boolean;

model Waits is Seconds[];

@route("/encoded")
interface Encoded {
  @route("/seconds") @put seconds(@body body: Seconds[]): Seconds[];
  @route("/named") @put named(@body body: Waits): Waits;
  @route("/nested") @put nested(@body body: Record<Seconds[]>): Record<Seconds[]>;
  @route("/unix") @put unix(@body body: Record<Unix>): Record<Unix>;
  @route("/dates") @put dates(@body body: (HttpDate | null)[]): (HttpDate | null)[];
  @route("/bytes") @put byteList(@body body: UrlBytes[]): UrlBytes[];
  @route("/numbers") @put numbers(@body body: TextNumber[]): TextNumber[];
  // Numbers from 0 to 255 are numbers in a list too, where bytes are text.
  @route("/small") @put small(@body body: uint8[]): uint8[];
  @route("/grid") @put grid(@body body: uint8[][]): uint8[][];
  @route("/small-map") @put smallMap(@body body: Record<uint8[]>): Record<uint8[]>;
  @route("/small-text") @put smallText(@body body: TextByte[]): TextByte[];
  @route("/blobs") @put blobs(@body body: bytes[]): bytes[];
  // They are numbers in XML and in a form too.
  @route("/small-xml") @put smallXml(@header contentType: "application/xml", @body body: uint8[]): {
    @header contentType: "application/xml";
    @body body: uint8[];
  };
  @route("/grid-xml") @put gridXml(@header contentType: "application/xml", @body body: uint8[][]): {
    @header contentType: "application/xml";
    @body body: uint8[][];
  };
  @route("/map-xml") @put mapXml(
    @header contentType: "application/xml",
    @body body: Record<int32[]>,
  ): {
    @header contentType: "application/xml";
    @body body: Record<int32[]>;
  };
  @route("/small-text-xml") @put smallTextXml(
    @header contentType: "application/xml",
    @body body: TextByte[],
  ): {
    @header contentType: "application/xml";
    @body body: TextByte[];
  };
  @route("/seconds-xml") @put secondsXml(
    @header contentType: "application/xml",
    @body body: Seconds[],
  ): {
    @header contentType: "application/xml";
    @body body: Seconds[];
  };
  @route("/dates-xml") @put datesXml(
    @header contentType: "application/xml",
    @body body: HttpDate[],
  ): {
    @header contentType: "application/xml";
    @body body: HttpDate[];
  };
  @route("/small-form") @put smallForm(
    @header contentType: "application/x-www-form-urlencoded",
    @body body: Record<uint8[]>,
  ): Record<uint8[]>;
  @route("/flags") @put flags(@body body: Record<TextFlag>): Record<TextFlag>;
  // A single value is text or raw bytes unless the content type says otherwise.
  @route("/one") @put one(
    @header contentType: "application/json",
    @body @encode("milliseconds", float64) body: duration,
  ): {
    @header contentType: "application/json";
    @body @encode("unixTimestamp", int32) at: utcDateTime;
  };
  @route("/blob") @put blob(
    @header contentType: "application/json",
    @body @encode("base64url") body: bytes,
  ): {
    @header contentType: "application/json";
    @body @encode("base64url") blob: bytes;
  };
  @route("/maybe") @put maybe(@header contentType?: "application/json", @body body?: Seconds): {
    @header contentType: "application/json";
    @body body?: Seconds;
  };
  @route("/nullable") @put nullable(
    @header contentType: "application/json",
    @body body: Seconds | null,
  ): {
    @header contentType: "application/json";
    @body body: Seconds | null;
  };
  @route("/limited") @put limited(
    @query @maxValue(5) take?: int32,
    @body @minItems(1) body: Seconds[],
  ): void;

  @route("/form") @put form(
    @header contentType: "application/x-www-form-urlencoded",
    @body body: Record<Seconds>,
  ): Record<Seconds>;

  @route("/text/seconds") @put textSeconds(
    @header contentType: "text/plain",
    @body @encode("seconds", int32) body: duration,
  ): {
    @header contentType: "text/plain";
    @body @encode("seconds", int32) wait: duration;
  };
  @route("/text/date") @put textDate(@header contentType: "text/plain", @body body: HttpDate): {
    @header contentType: "text/plain";
    @body at: HttpDate;
  };
  @route("/text/unix") @put textUnix(
    @header contentType: "text/plain",
    @body body?: unixTimestamp32,
  ): {
    @header contentType: "text/plain";
    @body at?: unixTimestamp32;
  };
  @route("/text/url") @put textUrl(@header contentType: "text/plain", @body body: UrlBytes): {
    @header contentType: "text/plain";
    @body blob: UrlBytes;
  };
  @route("/text/base64") @put textBase64(
    @header contentType: "text/plain",
    @body @encode("base64") body: bytes,
  ): {
    @header contentType: "text/plain";
    @body @encode("base64") blob: bytes;
  };
  @route("/text/flag") @put textFlag(@header contentType: "text/plain", @body body: TextFlag): {
    @header contentType: "text/plain";
    @body flag: TextFlag;
  };
}
