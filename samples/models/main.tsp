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

@route("/widgets")
interface Widgets {
  @get read(): Widget | Bag | Derived | Page<Widget>;
  @post create(@body widget: Widget): void;
}
