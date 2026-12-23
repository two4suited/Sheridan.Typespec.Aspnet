// Compiled so that the .NET tests in test/dotnet/validation.Tests can check every constraint.
import "@typespec/http";

using Http;

@service
@useAuth(NoAuth)
namespace Validation_Sample;

@minLength(2)
scalar Code extends string;

@maxItems(2)
model Few is Array<string>;

model Thing {
  @maxLength(4) code?: Code;
  @pattern("^[a-z]+$", "Lower case only.") word?: string;
  @format("uuid") id?: string;
  @format("email") mail?: string;
  @minValue(1) @maxValue(10) count?: int32;
  @minValueExclusive(0) @maxValueExclusive(1) ratio?: float64;
  @maxValue(9007199254740993) big?: int64;
  @minItems(1) tags?: string[];
  few?: Few;
  required: string;
  @pattern("^a$") exact?: string;
  @pattern("^\\d+$") digits?: string;
  @maxValue(0.1) single?: float32;
  @maxLength(3000000000) huge?: string;
  inner?: Inner;
  nul?: Code | null;
}

model Inner {
  name: string;
}

// Required, so each is to be sent, though it may be null.
model Nullables {
  @minLength(2) note: string | null;
  list: string[] | null;
  inner: Inner | null;
  @pattern("^\\p{Letter}+$") word?: string;
}

@route("/nullables")
@post
op nullables(@body nullables: Nullables): void;

model Owner {
  inner: Inner;
}

@route("/owners")
op own(@body owner: Owner): void;

model Nested {
  one?: Inner;
  many?: Inner[];
  named?: Record<Inner>;
  deep?: Level;
}

model Level {
  @maxLength(1) letter?: string;
  next?: Level;
}

@discriminator("kind")
model Pet {
  kind: string;
}

model Cat extends Pet {
  kind: "cat";
  @maxValue(9) lives: int32;
}

@discriminator("kind")
model Bird {
  name?: string;
}

@discriminator("breed")
model Parrot extends Bird {
  kind: "parrot";
  breed: string;
}

model Macaw extends Parrot {
  breed: "macaw";
  @minValue(1) wingspan: int32;
}

model Sparrow extends Bird {
  kind: "sparrow";
  friend?: Bird;
}

@route("/birds")
@post
op flock(@body bird: Bird): void;

@route("/nested")
op nest(@body nested: Nested): void;

@route("/list")
@post
op levels(@body levels: Level[]): void;

@route("/pets")
@post
op adopt(@body pet: Pet): void;

@route("/search/{code}")
@get
op search(
  @path code: Code,
  @query @minLength(2) q?: string,

  @query
  @minValue(1)
  @maxValue(5)
  limit?: int32 = 3,

  @query @maxValue(0.5) rate: float64,
  @header("x-trace") @format("uuid") trace?: string,
  @query @maxItems(2) tags?: string[],
  @query(#{ explode: true }) @minItems(2) ids?: int32[],
  @cookie @pattern("^[a-z]+$") theme?: string,
): void;

#deprecated "Use Thing."
model Old {
  @maxLength(2) name?: string;
}

#suppress "deprecated" "This sample uses a deprecated model on purpose."
@route("/old")
@post
op old(@body body: Old): void;

@route("/batch")
@post
op batch(@body @maxItems(1) levels: Level[]): void;

@route("/note")
@post
op note(@header contentType: "text/plain", @body @maxLength(3) note: string): void;

@route("/count")
@get
op count(@cookie @minValue(3) least?: int32, @cookie @pattern("^a, B = c$") mark?: string): void;

@route("/things")
interface Things {
  @post create(@body thing: Thing): void;
  @patch update(@body patch: MergePatchUpdate<Thing>): void;
}

enum Color {
  Red: "red",
  DarkBlue: "dark-blue",
}

@route("/combined")
@post
op combine(
  @body thing: Thing,
  @query @maxItems(1) tags?: string[],
  @query(#{ explode: true }) @minItems(2) ids?: int32[],
  @query(#{ explode: true }) @minItems(1) kinds?: string[] = #["a"],
  @header("x-days") @maxItems(1) days?: utcDateTime[],
  @cookie @maxItems(1) colors?: string[],
  @cookie @minValue(3) least?: int32,
  @cookie color?: Color,

  @cookie
  @minLength(2)
  @pattern("^[a-z]+$")
  mark?: string,
): void;

@route("/annotate")
@post
op annotate(
  @header contentType: "text/plain",
  @body @maxLength(3) note: string,
  @query @maxItems(1) tags?: string[],
  @cookie @maxItems(1) colors?: string[],
): void;

// Constraints on what lists, dictionaries and unions hold.
@maxLength(2)
@pattern("^[a-z]*$", "Lower case only.")
scalar Tag extends string;

@maxValue(5)
scalar Score extends int32;

@maxValue(50)
scalar Total extends int64;

@format("uuid")
scalar Key extends string;

@maxItems(2)
model Pair is Array<Tag>;

union Mark {
  tag: Tag,
  score: Score,
}

@discriminated
union Amount {
  score: Score,
  total: Total,
}

model Entry {
  @maxLength(2) name: string;
  tags?: Tag[];
}

union Choice {
  entry: Entry,
  count: Score,
}

union Rows {
  rows: Entry[][],
  count: int32,
}

// Reached only through a union.
model Lone {
  @maxLength(1) letter: string;
}

union Solo {
  lone: Lone,
  count: int32,
}

// Nothing of its own to check, beside what it does not name.
model Loose {
  id?: int32;
  ...Record<Score>;
}

model Held {
  solo?: Solo;
  tags?: Tag[];
  pairs?: Pair[];
  scores?: Record<Score>;
  deep?: Record<Tag[]>[];
  keys?: Key[];
  mark?: Mark;
  marks?: Mark[];
  amount?: Amount;
  named?: Record<Entry>;
  grid?: Entry[][];
  choice?: Choice;
  choices?: Record<Choice>;
  rows?: Rows;
  maybe?: Record<Tag | null> | null;
}

model Extras {
  id: string;
  ...Record<Score>;
}

model Entries {
  id: string;
  ...Record<Entry>;
}

// Not patched, as typed additional properties cannot be.
model Keeper {
  loose?: Loose;
  solo?: Solo;
}

// What a base does not name is checked for a derived model too.
model Based {
  id: string;
  ...Record<Score>;
}

model Derived extends Based {
  @maxValue(2) note?: Score;
}

model Deriving {
  items?: Derived[];
  one?: Derived;
}

@route("/held")
interface HeldValues {
  @post create(@body held: Held): void;
  @patch update(@body patch: MergePatchUpdate<Held>): void;
  @route("/extras") @post extras(@body extras: Extras): void;
  @route("/entries") @post entries(@body entries: Entries): void;
  @route("/solo")
  @post
  solo(@header contentType: "application/json", @body solo: Solo): void;
  @route("/loose") @post loose(@body loose: Loose): void;
  @route("/keeper") @post keeper(@body keeper: Keeper): void;
  @route("/derived") @post derived(@body derived: Derived): void;
  @route("/deriving") @post deriving(@body deriving: Deriving): void;
  @route("/tags") @post tags(@body @maxItems(2) tags: Tag[]): void;
  @route("/named") @post named(@body named: Record<Entry>): void;
  @route("/grid") @post grid(@body grid: Entry[][]): void;
  @route("/mark")
  @post
  mark(@header contentType: "application/json", @body mark: Mark): void;

  @route("/search/{ids}")
  @get
  search(
    @path ids: Score[],
    @query @maxItems(2) tags?: Tag[],
    @query(#{ explode: true }) words?: Tag[],
    @query(#{ explode: true }) scores?: Score[],
    @query totals?: Total[] = #[1],
    @header("x-scores") sent?: Score[],
    @cookie crumbs?: Tag[],
  ): void;

  @route("/combined")
  @post
  combine(
    @body held: Held,
    @query tags?: Tag[],
    @query(#{ explode: true }) scores?: Score[],
    @cookie crumbs?: Tag[],
  ): void;

  @route("/form")
  @post
  form(@header contentType: "application/x-www-form-urlencoded", @body form: FormValues): void;

  @route("/xml")
  @post
  xml(@header contentType: "application/xml", @body xml: FormValues): void;
}

model FormValues {
  tags: Tag[];
  scores?: Record<Score>;
  named?: Record<Entry>;
}

/** Values that are never null, though C# would let JSON send it. */
model Sent {
  link?: url;
  data: bytes;
  address: url;
  label?: string = "x";
}

@route("/sent")
@post
op sent(@body body: Sent): void;
