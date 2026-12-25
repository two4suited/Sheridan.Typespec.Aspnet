// Compiled so that the .NET tests in test/dotnet/models.Tests can exercise generated models.
import "@typespec/http";

using Http;

@service
@useAuth(NoAuth)
namespace Models;

/** A widget with <markup> & "quotes". */
model Widget {
  /** Identifier. */
  id: string;

  @encodedName("application/json", "display_name")
  name?: string = "dial";

  count: int32;
  ratio?: float32 = 1.5;
  price?: decimal = 2.5;
  enabled?: boolean = true;
  nullable: string | null;
  tags: string[];
  scores?: Record<int32>;
  anything: unknown;
  many: Record<unknown>[];
  made: utcDateTime;
  seen?: utcDateTime[];
  waits?: duration[];
  @encode("rfc7231") modified?: offsetDateTime;
  @encode(string) big?: int64;
  removed: never;
  part: {
    code: string;
  };
  children?: Widget[];
  kind: "widget";
}

#deprecated "use Widget"
model Old {
  #deprecated "gone"
  must: string;
  #deprecated "gone"
  may?: string;
}

#suppress "sheridan-typespec-aspnet/name-collision" "This sample tests the name collision."
model Serialization {
  #suppress "deprecated" "This sample tests a use of a deprecated type."
  old: Old;
  big?: int64 = 9007199254740993;
}

model OpenBase {
  a: string;
  ...Record<unknown>;
}

model OpenDerived extends OpenBase {
  #suppress "sheridan-typespec-aspnet/name-collision" "This sample tests the name collision."
  additionalProperties: string;
  ...Record<unknown>;
}

model Bag {
  fixed: string;
  ...Record<unknown>;
}

model Base {
  id: string;
}

model Derived extends Base {
  Id2: int32;
}

model Page<T> {
  items: T[];
}

model Item {
  @visibility(Lifecycle.Read) id: string;
  @visibility(Lifecycle.Create) secret?: string;
  name: string;
  note?: string | null;
  due?: utcDateTime;
  until?: utcDateTime | null;
  stamps?: utcDateTime[];
  byKey?: Record<Leaf>;
}

model Leaf {
  value: string;
}

@route("/items")
interface Items {
  @get read(): Item;
  @post create(@body item: Item): Item;
  @put replace(@body item: Item): Item;
  @patch update(@body patch: MergePatchUpdate<Item>): Item;
}

@encode("base64url")
scalar Token extends bytes;

@encode(string)
scalar Big extends int64;

model Encoded {
  matrix: duration[][];
  maybe: (utcDateTime | null)[];
  tokens: (Token | null)[];
  byDay: Record<utcDateTime>;
  waits: Record<duration[]>;
  later: Record<utcDateTime | null>[];
  bigs: Big[][];
  counts: Record<Big>;
  small: uint8[];
  grid: uint8[][];
}

model Labelled {
  @visibility(Lifecycle.Read) id: string;
  name: string;
  ...Record<int32>;
}

model Named {
  @maxLength(10) kind: string;
  note?: string = "n";
  #deprecated "old"
  gone?: string;
}

model Aged {
  #deprecated "old"
  count?: int32 = 5;
}

model Counted extends Aged {
  count: int32;
}

model Narrowed extends Named {
  kind: "narrow";
  note?: string = "m";
  gone?: string;
}

model Narrowest extends Narrowed {
  kind: "narrow";
}

model AdditionalProperties {
  #suppress "sheridan-typespec-aspnet/name-collision" "This sample tests the name collision."
  additionalPropertiesValues: string;
  ...Record<string>;
}

model EncodedPatch {
  big: Big;
  bigs?: Big[] | null;
  small?: uint8[];
}

model Totals {
  label: string;
  ...Record<int32>;
}

model MoreTotals extends Totals {
  other: int32;
}

model Moments {
  label: string;
  ...Record<utcDateTime>;
}

model Parts {
  label: string;
  ...Record<Leaf>;
}

model Codes {
  label: string;
  ...Record<Big>;
}

/** Discriminated, with no model deriving from it. */
@discriminator("kind")
model Fish {
  kind: string;
  size: int32;
}

/** Told apart by kind, and patched with the models deriving from it. */
@discriminator("kind")
model Pet {
  name: string;
  nick?: string;
}

model Dog extends Pet {
  kind: "dog";
  bark?: string;
  age: int32;
}

model Cat extends Pet {
  kind: "cat";
  lives?: int32;
}

model Owner {
  pet: Pet;
}

/** Holds a list of models told apart by kind, which a patch replaces whole. */
model Kennel {
  pets?: Pet[];
}

// Secrets, which `ToString()` does not print, and defaults that C# has no literal for.
@secret
scalar Password extends string;

model Account {
  user: string;
  @secret password: string;
  recovery?: Password;
  @secret pin?: int32;
  roles?: string[] = #["reader"];
  since?: plainDate = plainDate.fromISO("2024-01-01");
  at?: plainTime = plainTime.fromISO("10:11:12");
  made?: utcDateTime = utcDateTime.fromISO("2024-01-01T00:00:00Z");
  wait?: duration = duration.fromISO("PT1H");
}

model SignInForm {
  user: HttpPart<string>;
  @secret password: HttpPart<string>;
}

model Admin extends Account {
  @secret key?: string;
  level?: int32;
}

@route("/widgets")
interface Widgets {
  @route("/pets") @patch patchPet(@body patch: MergePatchUpdate<Pet>): void;
  @route("/owners") @patch patchOwner(@body patch: MergePatchUpdate<Owner>): void;
  @route("/kennels") @patch patchKennel(@body patch: MergePatchUpdate<Kennel>): void;
  @route("/fish") @get fish(): Fish;
  @route("/encoded") @get encoded(): Encoded;
  @route("/totals") @get totals(): MoreTotals;
  @route("/moments") @get moments(): Moments;
  @route("/parts") @get parts(): Parts;
  @route("/codes") @get codes(): Codes;
  @route("/named") @get named(): AdditionalProperties;
  @route("/narrowed") @get narrowed(): Narrowest;
  @route("/counted") @get counted(): Counted;
  @route("/labelled") @post label(@body labelled: Labelled): Labelled;
  @route("/encoded") @patch patchEncoded(@body patch: MergePatchUpdate<EncodedPatch>): void;
  @get read(): Widget;
  @route("/bag") @get bag(): Bag;
  @route("/derived") @get derived(): Derived;
  @route("/page") @get page(): Page<Widget>;
  @route("/serialization") @get serialization(): Serialization;
  @route("/open") @get open(): OpenDerived;
  // Items that may be null, which a controller's attributes must be able to name.
  @route("/sparse") @get sparse(): (Widget | null)[];
  @route("/sparse-map") @get sparseMap(): Record<string | null>;
  @post create(@body widget: Widget): void;
  @route("/accounts") @post account(@body account: Account): Account;
  @route("/admins") @get admin(): Admin;
  @route("/sign-ins") @post signIn(
    @header contentType: "multipart/form-data",
    @multipartBody body: SignInForm,
  ): {
    @header @secret token: string;
    @body user: string;
  };
}
