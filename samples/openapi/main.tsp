// The .NET tests in test/dotnet/openapi.Tests compare the document the server serves with the
// one @typespec/openapi3 writes for this spec.
import "@typespec/http";
import "@typespec/openapi";

using Http;
using OpenAPI;

@service(#{ title: "Sample API" })
@info(#{ version: "2.0", contact: #{ name: "Samples", `x-team`: "api" } })
@externalDocs("https://example.com/docs")
@useAuth(NoAuth)
namespace OpenApi;

enum Color {
  Red: "red",
  DarkBlue: "dark-blue",
}

model Part {
  @maxLength(8) code: string;
}

model Widget {
  @visibility(Lifecycle.Read) id: string;
  @minLength(1) name: string;
  @minValue(1) @maxValue(9) weight?: int32;
  @maxItems(3) parts?: Part[];
  color: Color;
  colors?: Color[];
  shades?: Record<Color>;
  made?: utcDateTime;
}

@error
model Problem {
  message: string;
}

model Change {
  small?: uint8[];
  smallOrNone?: uint8[] | null;
  counts?: int32[];
  countsOrNone?: int32[] | null;
  @pattern("^[a-z]+$") code?: string;
  count?: int32;
}

// Listed first, so that Part is first described as a case of a union.
@route("/first")
@get
op first(): {
  @body found: Part | Problem;
};

@route("/changes")
@patch(#{ implicitOptionality: false })
op change(@body change: MergePatchUpdate<Change>): void;

@route("/widgets")
interface Widgets {
  /** Every widget, a page at a time. */
  @summary("List widgets")
  @get
  list(
    @query @maxValue(100) limit?: int32 = 10,
    @query color?: Color,
    @query since?: utcDateTime,
    @header("x-trace") @format("uuid") trace?: string,
    @cookie @maxLength(16) theme?: string,
  ):
    | {
        @header("x-total") total: int32;
        @body widgets: Widget[];
      }
    | Problem;

  @route("/search")
  @post
  search(@query term: string, @header("x-view") view: string):
    | Widget[]
    | {
        @header("x-names") names: boolean;
        @body found: string[];
      };

  @route("/{id}") @get read(@path id: string):
    | Widget
    | {
        @statusCode status: 404;
        @body error: Problem;
      }
    | {
        @statusCode
        @minValue(500)
        @maxValue(599)
        status: int32;

        @body error: Problem;
      };

  @post create(@body widget: Widget): {
    @statusCode status: 201;
    @header location: url;
    @body created: Widget;
  };

  #deprecated "Use remove."
  @route("/{id}") @delete discard(@path id: string): void;

  @route("/{id}/note")
  @put
  note(
    @path id: string,
    @header contentType: "text/plain",
    @body @maxLength(100) text: string,
  ): void;
}

model Numbers {
  small: uint8[];
  grid?: uint8[][];
  smallOrNone: uint8[] | null;
  smallByName: Record<uint8[]>;
  smallMaybe?: uint8[];
  smallMaybeOrNone?: uint8[] | null;
  counts: int32[] | null;
  countsMaybe?: int32[];
  countsMaybeOrNone?: int32[] | null;
  tiny: int8;
  wide: uint32;
  single: float32;
  exact: decimal;
  safe: safeint;
  chosen?: Color | null;
  @encode("unixTimestamp", int32) seen: utcDateTime | null;
  waits: duration[];
}

// What a handler's types do not say of a value.
@route("/detail")
interface Detail {
  @operationId("renamed")
  @route("/named")
  @get
  named(): void;

  @route("/binary")
  @post
  binary(@header contentType: "application/octet-stream", @body data: bytes): {
    @header contentType: "application/octet-stream";
    @body data: bytes;
  };

  @route("/values")
  @get
  values(
    @header when: utcDateTime,
    @header @encode("unixTimestamp", int32) stamp: utcDateTime,
    @query @encode("seconds", int32) wait?: duration,
    @query size?: int64 = 5,
    @query ratio?: float32 = 0.5,
    @query flag?: boolean = true,
    @query color?: Color = Color.Red,
  ): {
    @header expires: utcDateTime;
  };

  @route("/maybe") @post maybe(@body body?: Part): void;
  @route("/either") @get either(): {
    @body found: Widget | Problem;
  };
  @route("/numbers") @get numbers(): Numbers;
  // Label and matrix path parameters are written with a style, not in the path.
  @route("/label{.id}") @get label(@path id: int32): void;
  @route("/label-list{.ids*}") @get labelList(@path ids: int32[]): void;
  @route("/matrix{;id}") @get matrix(@path id: int32): void;
  @route("/matrix-list{;ids}") @get matrixList(@path ids: string[]): void;
  @route("/matrix-exploded{;ids*}") @get matrixExploded(@path ids: int32[]): void;
  // Lists written as one value, or as one string in a body.
  @route("/delimited") @get delimited(
    @query @encode(ArrayEncoding.pipeDelimited) pipes?: string[],
    @query @encode(ArrayEncoding.spaceDelimited) spaces?: string[],
    @query @encode(ArrayEncoding.commaDelimited) commas?: string[],
  ): void;
  // Records and models in a parameter.
  @route("/record-label{.rec}") @get recordLabel(@path rec: Record<int32>): void;
  @route("/record-label-exploded{.rec*}") @get recordLabelExploded(@path rec: Record<int32>): void;
  @route("/record-matrix-exploded{;rec*}") @get recordMatrixExploded(
    @path rec: Record<int32>,
  ): void;
  @route("/record-simple/{rec}") @get recordSimple(@path rec: Record<int32>): void;
  @route("/record-simple-exploded/{rec*}") @get recordSimpleExploded(
    @path rec: Record<int32>,
  ): void;
  @route("/record-query{?rec*}") @get recordQuery(@query rec: Record<int32>): void;
  @route("/record-query-listed{?rec}") @get recordQueryListed(@query rec: Record<int32>): void;
  @route("/model-query{?pair}") @get modelQuery(@query pair: Mark): void;
  @route("/model-query-exploded{?pair*}") @get modelQueryExploded(@query pair: Mark): void;
  @route("/tagged") @post tagged(@body body: Tagged): void;
  @route("/pinned")
  @patch(#{ implicitOptionality: false })
  pinned(@body body: MergePatchUpdate<Pinned>): void;
}

model Mark {
  field: string;
  value?: int32;
}

model Tagged {
  @encode(ArrayEncoding.pipeDelimited) tags: string[];
  @encode(ArrayEncoding.spaceDelimited) colors?: Color[];
}

// A merge-patch of lists written as one string.
model Pinned {
  @encode(ArrayEncoding.pipeDelimited) marks?: string[];
  @encode(ArrayEncoding.pipeDelimited) notes?: string[] | null;
}

model Cat {
  lives: int32;
}

model Dog {
  bark: string;
}

@discriminated
union Wrapped {
  cat: Cat,
  `big-dog`: Dog,
  text: string,
}

@discriminated(#{ envelope: "none", discriminatorPropertyName: "type" })
union Inline {
  cat: Cat,
  dog: Dog,
}

/** A union that holds itself, which has no end unless it refers to itself. */
@discriminated
union Branch {
  leaf: Cat,
  fork: Fork,
}

model Fork {
  branches: Branch[];
}

/** Told apart by name, held by a model that only a union case leads to. */
@discriminated
union Toy {
  ball: Ball,
}

model Ball {
  size: int32;
}

model Crate {
  toy: Toy;
}

model Move {
  to?: Inline;
  either?: string | int32;
}

/** Unions that hold one another, which are each described once. */
@discriminated
union Room1 {
  hall: Hall,
  cat: Cat,
}
@discriminated
union Room2 {
  hall: Hall,
  cat: Cat,
}
@discriminated
union Room3 {
  hall: Hall,
  cat: Cat,
}
@discriminated
union Room4 {
  hall: Hall,
  cat: Cat,
}
@discriminated
union Room5 {
  hall: Hall,
  cat: Cat,
}
@discriminated
union Room6 {
  hall: Hall,
  cat: Cat,
}
@discriminated
union Room7 {
  hall: Hall,
  cat: Cat,
}
@discriminated
union Room8 {
  hall: Hall,
  cat: Cat,
}
@discriminated
union Room9 {
  hall: Hall,
  cat: Cat,
}

model Hall {
  r1?: Room1;
  r2?: Room2;
  r3?: Room3;
  r4?: Room4;
  r5?: Room5;
  r6?: Room6;
  r7?: Room7;
  r8?: Room8;
  r9?: Room9;
}

model Kennel {
  hall?: Hall;
  tree?: Branch;
  packed?: Crate | Cat;
  gaps?: (Inline | null)[];
  one: Wrapped;
  other?: Inline;
  many: Inline[];
  maybe: Wrapped | null;
}

@route("/pets")
interface Pets {
  @route("/wrapped") @post wrapped(@body body: Kennel): Kennel;
  @route("/inline") @post inline(@body body: Inline): Inline;
  @route("/kennel") @get kennel(): Kennel;
  @route("/move")
  @patch(#{ implicitOptionality: false })
  move(@body move: MergePatchUpdate<Move>): void;
}

// Models told apart by a property, held by a merge patch beside a property of the same type.
@summary("An animal")
@discriminator("kind")
model Animal {
  kind: string;
  name?: string;
}

model Lion extends Animal {
  kind: "lion";
  mane?: boolean;
}

model Zebra extends Animal {
  kind: "zebra";
  stripes?: int32;
}

model Zoo {
  star?: Animal;
  other?: Animal;
  herd?: Animal[];
  @minValue(1) age?: int32;
  years?: int32;
}

@route("/zoos")
interface Zoos {
  @patch(#{ implicitOptionality: false })
  change(@body body: MergePatchUpdate<Zoo>): void;
}

// An enum with uses that may be null beside uses that may not, which share its schema.
enum Shade {
  light: "light",
  dark: "dark",
}

model Swatch {
  chosen: Shade | null;
  gaps: (Shade | null)[];
  holes: Record<Shade | null>;
  grid: (Shade | null)[][];
  shade: Shade;
  shades: Shade[];
  named: Record<Shade>;
}

model Repaint {
  trim?: Shade;
  base: Shade;
}

@route("/swatches")
interface Swatches {
  @get read(): Swatch;
  @put write(@body shades: (Shade | null)[]): Shade[];
  @patch(#{ implicitOptionality: false })
  repaint(@body body: MergePatchUpdate<Repaint>): void;
}

// Dates and durations that no property declares.
@route("/times")
interface Times {
  @route("/dates") @put dates(@body body: utcDateTime[]): offsetDateTime[];
  @route("/durations") @put durations(@body body: duration[]): Record<duration>;
}

// Bodies that no property declares, with an encoding of their own. Each encoding is on a scalar,
// as @typespec/openapi3 leaves out one on a body's own property.
@encode("seconds", int32)
scalar Seconds extends duration;
@encode("milliseconds", float64)
scalar Millis extends duration;
@encode("unixTimestamp", int64)
scalar Unix extends utcDateTime;
@encode("rfc7231")
scalar HttpDate extends utcDateTime;
@encode("base64url")
scalar UrlBytes extends bytes;
@encode(string)
scalar TextNumber extends int64;

@route("/encoded")
interface Encoded {
  @route("/seconds") @put seconds(@body body: Seconds[]): Record<Millis>;
  @route("/unix") @put unix(@body body: Record<Unix[]>): HttpDate[];
  @route("/bytes") @put byteList(@body body: UrlBytes[]): TextNumber[];
  @route("/small") @put small(@body body: uint8[]): Record<uint8[][]>;
  @route("/one") @put one(@header contentType: "application/json", @body body: Unix): {
    @header contentType: "application/json";
    @body blob: UrlBytes;
  };
  @route("/text") @put text(@header contentType: "text/plain", @body body: Seconds): {
    @header contentType: "text/plain";
    @body at: HttpDate;
  };
  @route("/text/number") @put textNumber(@header contentType: "text/plain", @body body: Unix): {
    @header contentType: "text/plain";
    @body count: TextNumber;
  };
  @route("/text/bytes") @put textBytes(@header contentType: "text/plain", @body body: UrlBytes): {
    @header contentType: "text/plain";
    @body blob: UrlBytes;
  };
  @route("/form") @put form(
    @header contentType: "application/x-www-form-urlencoded",
    @body body: Record<Seconds>,
  ): void;
}

// Each way to sign in, and operations that ask for them in turn.
model Flow {
  type: OAuth2FlowType.implicit;
  authorizationUrl: "https://login.example.com/authorize";
  scopes: ["read", "write"];
}

model CodeFlow {
  type: OAuth2FlowType.authorizationCode;
  authorizationUrl: "https://login.example.com/authorize";
  tokenUrl: "https://login.example.com/token";
  refreshUrl: "https://login.example.com/refresh";
  scopes: ["admin"];
}

/** A key with "quotes" and a \\ in its description. */
model Described is ApiKeyAuth<ApiKeyLocation.query, "code">;

@route("/signed")
interface Signed {
  @route("/bearer")
  @useAuth(BearerAuth)
  @get
  bearer(): void;
  @route("/key")
  @useAuth(ApiKeyAuth<ApiKeyLocation.header, "x-key">)
  @get
  key(): void;
  @route("/basic")
  @useAuth(BasicAuth)
  @get
  basic(): void;
  @route("/scoped")
  @useAuth(OAuth2Auth<[Flow, CodeFlow], ["read"]>)
  @get
  scoped(): void;
  @route("/described")
  @useAuth(Described)
  @get
  described(): void;
  @route("/connected")
  @useAuth(OpenIdConnectAuth<"https://login.example.com/.well-known/openid-configuration">)
  @get
  connected(): void;
  @route("/either")
  @useAuth(BearerAuth | NoAuth)
  @get
  either(): void;
  @route("/both")
  @useAuth([BearerAuth, ApiKeyAuth<ApiKeyLocation.header, "x-key">])
  @get
  both(): void;
}

@encode("seconds", int64)
scalar LongSeconds extends duration;

// A form of parts, with a file and a part that repeats.
@route("/forms")
interface Forms {
  @post
  upload(
    @header contentType: "multipart/form-data",
    @multipartBody parts: {
      title: HttpPart<string>;
      picture: HttpPart<File>;
      tags?: HttpPart<string>[];
      small?: HttpPart<uint8[]>;
      grid?: HttpPart<uint8[][]>;
      byName?: HttpPart<Record<uint8[]>>;
      grids?: HttpPart<uint8[][]>[];
      digits?: HttpPart<uint8>[];
      counts?: HttpPart<int32[]>;
      wait?: HttpPart<LongSeconds>;
      waits?: HttpPart<LongSeconds[]>;
      waitsByName?: HttpPart<Record<LongSeconds>>[];
      textNumbers?: HttpPart<TextNumber[]>;
    },
  ): void;
}
