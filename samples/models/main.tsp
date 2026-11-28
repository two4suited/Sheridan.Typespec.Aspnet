// Compiled so that the .NET tests in test/dotnet/models.Tests can exercise generated models.
import "@typespec/http";

using Http;

@service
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

model Serialization {
  old: Old;
  big?: int64 = 9007199254740993;
}

model OpenBase {
  a: string;
  ...Record<unknown>;
}

model OpenDerived extends OpenBase {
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

@route("/widgets")
interface Widgets {
  @get read(): Widget;
  @route("/bag") @get bag(): Bag;
  @route("/derived") @get derived(): Derived;
  @route("/page") @get page(): Page<Widget>;
  @route("/serialization") @get serialization(): Serialization;
  @route("/open") @get open(): OpenDerived;
  @post create(@body widget: Widget): void;
}
