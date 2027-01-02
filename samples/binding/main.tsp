// Compiled so that the .NET tests in test/dotnet/binding.Tests can see what a service receives.
import "@typespec/http";
import "@typespec/xml";

using Http;
using TypeSpec.Xml;

@service
@useAuth(NoAuth)
namespace Binding;

enum Color {
  Red: "red",
  DarkBlue: "dark-blue",
}

enum Level {
  Low: 1,
  High: 2,
}

union Size {
  "small",
  "large",
  string,
}

scalar Sku extends string;

model Widget {
  name: string;
}

/** A model written as one parameter, as pairs of its properties and values. */
model Pair {
  field: string;
  value?: int32;
}

/** A number with a limit, which each value of a record must meet. */
@maxValue(10)
scalar Small extends int32;

/** A model whose properties have limits. */
model Named {
  @minLength(2) name: string;
  @maxValue(9) size?: int32;
  @encodedName("application/json", "wire-id") id?: int32;
}

/** Lists written as one string, each with another delimiter. */
model Tagged {
  @encode(ArrayEncoding.pipeDelimited) tags: string[];
  @encode(ArrayEncoding.spaceDelimited) colors: Color[];
  @encode(ArrayEncoding.newlineDelimited) lines?: string[];
  @encode(ArrayEncoding.commaDelimited) sizes: Size[];
}

model Part {
  id: int32;
  label?: string;
}

@discriminator("kind")
model Pet {
  kind: string;
}

model Cat extends Pet {
  kind: "cat";
  lives: int32;
}

model Node {
  name?: string;
  next?: Node;
  extra?: unknown;
}

/** One of every kind of value a form or XML body holds. */
model Order {
  code: string;
  count: int32;
  paid: boolean;
  price?: decimal;
  at?: utcDateTime;
  @encode(DurationKnownEncoding.seconds, int32) wait?: duration;
  @encode(string) big?: int64;
  color?: Color;
  level?: Level;
  tags: string[];
  numbers?: int32[];
  part?: Part;
  parts?: Part[];
  extras?: Record<int32>;
  pet?: Pet;
  @minLength(2) note?: string;
}

model Written {
  @visibility(Lifecycle.Create) name: string;
}

@name("XmlShelf")
model Shelf {
  @attribute @name("shelf-id") id: int32;

  @name("Label")
  label: string;

  @unwrapped
  note?: string;

  @name("AllBooks")
  books: Book[];

  @unwrapped
  tags: string[];

  empty: Book[];
}

@name("XmlBook")
model Book {
  title: string;
}

model Numbers {
  ratio?: float64;
  @encode(string) text?: float64;
  lists?: Record<float32[]>;
  ...Record<float64>;
}

@route("/echo")
interface Echo {
  @route("/order")
  @post
  order(
    @header contentType:
      | "application/json"
      | "application/xml"
      | "application/x-www-form-urlencoded",
    @body order: Order,
  ): void;

  @route("/order-list")
  @post
  orderList(@header contentType: "application/xml", @body parts: Part[]): void;

  @route("/pet")
  @post
  pet(
    @header contentType: "application/xml" | "application/x-www-form-urlencoded",
    @body pet: Pet,
  ): void;

  @route("/shelf")
  @post
  shelf(@header contentType: "application/xml", @body shelf: Shelf): void;

  @route("/node")
  @post
  node(@header contentType: "application/xml", @body node: Node): void;

  @route("/order-form")
  @post
  orderForm(@header contentType: "application/x-www-form-urlencoded", @body part?: Part): void;

  @route("/path/{id}/{day}/{color}")
  @get
  path(@path id: int32, @path day: plainDate, @path color: Color): void;

  @route("/query")
  @get
  query(
    @query text: string,
    @query count?: int64,
    @query flag?: boolean,
    @query price?: decimal,
    @query at?: utcDateTime,
    @query @encode(DateTimeKnownEncoding.unixTimestamp, int64) stamp?: utcDateTime,
    @query @encode(DurationKnownEncoding.seconds, int32) wait?: duration,
    @query period?: duration,
    @query color?: Color,
    @query level?: Level,
    @query size?: Size,
    @query sku?: Sku,
    @query link?: url,
    @query blob?: bytes,
    @query("page-size") pageSize?: int32,
  ): void;

  @route("/defaults")
  @get
  defaults(
    @query limit?: int32 = 20,
    @query name?: string = "all",
    @query color?: Color = Color.DarkBlue,
    @query since?: plainDate = plainDate.fromISO("2020-01-02"),
    @header("x-deep") deep?: boolean = true,
    @cookie theme?: string = "light",

    // Larger than JavaScript holds exactly.
    @query large?: int64 = 9007199254740993,
  ): void;

  @route("/lists")
  @get
  lists(
    @query joined?: string[],
    @query(#{ explode: true }) repeated?: string[],
    @query(#{ explode: true }) numbers: int32[],
    @query colors?: Color[],
    @header("x-ids") ids?: int32[],
  ): void;

  @route("/headers")
  @get
  headers(
    @header("x-name") name: string,
    @header("x-at") at?: utcDateTime,
    @header("x-count") count?: int32,
    @cookie session: string,
    @cookie visits?: int32,
  ): void;

  @route("/enum-cookies")
  @get
  enumCookies(
    @cookie needed: Color,
    @cookie color?: Color,
    @cookie fallback?: Color = Color.Red,
    @cookie level?: Level,
    @cookie shade?: "light" | "dark",
  ): void;

  @route("/dates")
  @get
  dates(
    @header("x-ats") ats: utcDateTime[],
    @header("x-since") since?: utcDateTime = utcDateTime.fromISO("2024-05-06T07:08:09Z"),
    @query count: int32 | null,
  ): void;

  @route("/rest/{+rest}") @get rest(rest: string): void;
  // Label and matrix expansion (RFC 6570), of one value and of lists.
  @route("/label{.id}") @get label(@path id: int32): void;
  @route("/label-list{.ids}") @get labelList(@path ids: string[]): void;
  @route("/label-exploded{.ids*}") @get labelExploded(@path ids: int32[]): void;
  // An exploded list keeps the separator of its style, whatever its encoding says.
  @route("/label-piped{.ids*}") @get labelPiped(
    @path
    @encode(ArrayEncoding.pipeDelimited)
    @minItems(2)
    ids: int32[],
  ): void;
  @route("/matrix{;id}") @get matrix(@path id: int32): void;
  @route("/matrix-list{;ids}") @get matrixList(@path ids: string[]): void;
  @route("/matrix-exploded{;ids*}") @get matrixExploded(@path ids: int32[]): void;
  // Lists written as one value, with the delimiter of their encoding.
  @route("/delimited") @get delimited(
    @query @encode(ArrayEncoding.pipeDelimited) pipes: string[],
    @query @encode(ArrayEncoding.spaceDelimited) spaces: int32[],
    @query @encode(ArrayEncoding.newlineDelimited) lines?: string[],
    @header("x-pipes") @encode(ArrayEncoding.pipeDelimited) piped?: string[],
  ): void;
  @route("/delimited-body") @post delimitedBody(@body body: Tagged): void;
  // Records and models, with each expansion.
  @route("/record-simple/{rec}") @get recordSimple(@path rec: Record<int32>): void;
  @route("/record-simple-exploded/{rec*}") @get recordSimpleExploded(
    @path rec: Record<int32>,
  ): void;
  @route("/record-label{.rec}") @get recordLabel(@path rec: Record<int32>): void;
  @route("/record-label-exploded{.rec*}") @get recordLabelExploded(@path rec: Record<int32>): void;
  @route("/record-matrix{;rec}") @get recordMatrix(@path rec: Record<int32>): void;
  @route("/record-matrix-exploded{;rec*}") @get recordMatrixExploded(
    @path rec: Record<int32>,
  ): void;
  @route("/record-path{/rec}") @get recordPath(@path rec: Record<int32>): void;
  @route("/record-path-exploded{/rec*}") @get recordPathExploded(@path rec: Record<int32>): void;
  @route("/path-list{/ids*}") @get pathList(@path ids: int32[]): void;
  @route("/path-list-optional{/ids*}") @get pathListOptional(@path ids?: int32[]): void;
  @route("/model-label-exploded{.pair*}") @get modelLabelExploded(@path pair: Pair): void;
  @route("/model-simple/{pair}") @get modelSimple(@path pair: Pair): void;
  @route("/record-query{?rec}") @get recordQuery(@query rec?: Record<int32>): void;
  @route("/record-query-exploded{?rec*}") @get recordQueryExploded(@query rec: Record<int32>): void;
  @route("/model-query{?pair}") @get modelQuery(@query pair: Pair): void;
  @route("/model-query-exploded{?pair*}") @get modelQueryExploded(
    @query pair: Pair,
    @query other?: string,
  ): void;
  @route("/record-text-matrix{;rec*}") @get recordTextMatrix(@path rec: Record<string>): void;
  // The limits of what a record's values and a model's properties are, which are checked.
  @route("/record-limited{?rec}") @get recordLimited(@query rec: Record<Small>): void;
  @route("/record-limited-exploded{?rec*}") @get recordLimitedExploded(
    @query rec: Record<Small>,
  ): void;
  @route("/model-limited{?named}") @get modelLimited(@query named: Named): void;
  @route("/model-limited-exploded{?named*}") @get modelLimitedExploded(@query named: Named): void;
  @route("/model-limited-simple/{named}") @get modelLimitedSimple(@path named: Named): void;
  @route("/optional{/page}") @get optional(@path page?: int32): void;

  @route("/base64url")
  @post
  base64Url(@header contentType: "application/json", @body @encode("base64url") data: bytes): void;
  // Compiled in both styles: a response of base64url bytes that may have no body.
  @route("/base64url-answer")
  @get
  base64UrlAnswer(): {
    @header contentType: "application/json";
    @body @encode("base64url") data?: bytes;
  };
  @route("/base64url-null")
  @post
  base64UrlNull(
    @header contentType: "application/json",
    @body @encode("base64url") data: bytes | null,
  ): void;
  // Nothing of it is visible in a query, so no body need be sent.
  @route("/unseen") @get unseen(@bodyRoot input: Written): void;
  @route("/unseen-typed")
  @get
  unseenTyped(@header contentType: "application/json", @bodyRoot input: Written): void;
  @route("/body") @post body(@body widget: Widget): void;
  @route("/maybe") @post maybe(@body widget?: Widget): void;
  @route("/delete") @delete remove(@body widget: Widget): void;
  @route("/get") @get fetch(@body widget: Widget): void;
  @route("/patch") @patch patch(@body change: MergePatchUpdate<Widget>): void;
  @route("/text") @post text(@header contentType: "text/plain", @body note: string): void;
  @route("/bytes")
  @post
  bytes(@header contentType: "application/octet-stream", @body data: bytes): void;
  // No parameter asks for the content type, so a request may name none.
  @route("/raw") @post raw(@body data: bytes): void;
  // ASP.NET Core takes a body that may be null as one that may be left out.
  @route("/nullable") @post nullable(@body widget: Widget | null): void;
  @route("/anything") @post anything(@body value: unknown): void;
  // Numbers that can be fractions: no thousands separator, and neither NaN nor infinity.
  @route("/numbers/{v}")
  @get
  numbers(
    @path v: float64,
    @query d?: decimal,
    @query f?: float32,
    @query(#{ explode: true }) many?: float64[],
    @query list?: float64[],
    @header("x-ratio") ratio?: float64,
    @cookie level?: float64,
  ): void;
  @route("/numbers") @post numberBody(@body numbers: Numbers): void;
  @route("/number-list") @post numberList(@body numbers: float32[]): void;
}
