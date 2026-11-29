// Compiled with mocks, so that the .NET tests in test/dotnet/examples.Tests can read the samples.
import "@typespec/http";

using Http;

@service
@useAuth(NoAuth)
namespace Examples;

enum Color {
  Red,
  DarkRed: "dark-red",
}

union Size {
  small: "s",
  other: string,
}

model Dog {
  bark: string;
}

union Pet {
  Dog,
  string,
}

@discriminator("kind")
model Shape {
  kind: string;
}

model Circle extends Shape {
  kind: "circle";
  radius: float64;
}

model Square extends Shape {
  kind: "square";
  side: int32;
}

@example(#{ code: "from-type" })
model Tag {
  code: string;
  note?: string;
}

model Node {
  name: string;
  next?: Node;
  children: Node[];
}

model Everything {
  text: string;
  @minLength(10) long: string;
  @maxLength(2) short: string;
  @format("uuid") id: string;
  @minValue(5) count: int32;
  @minValueExclusive(2) more: int64;
  @maxValue(-3) less: int8;
  big: uint64;
  ratio: float32;
  price: decimal;
  on: boolean;
  data: bytes;
  site: url;
  day: plainDate;
  time: plainTime;
  made: utcDateTime;
  seen: offsetDateTime;
  wait: duration;
  color: Color;
  size: Size;
  pet: Pet;
  shape: Shape;
  tag: Tag;
  tags: Tag[];
  byName: Record<Tag>;
  matrix: int32[][];
  maybe: string | null;
  anything: unknown;
  node: Node;
  kind: "everything";
  left?: string;
  @example("from-property") given?: string;
}

model Order {
  id: string;
  total: decimal;
  lines: int32[];
  color: Color;
  size: Size;
  shape: Shape;
  placed: utcDateTime;
  note?: string;
}

model Cat {
  lives: int32;
}

@discriminated
union Animal {
  dog: Dog,
  cat: Cat,
}

model Level1 {
  next: Level2;
}

model Level2 {
  next: Level3[];
}

model Level3 {
  next: Level4;
}

model Level4 {
  next: Level5;
}

model Level5 {
  animal: Animal;
  name: string;
}

// Each holds the other, one of them only if it likes.
model Parent {
  child?: Child;
  pets: Animal[];
}

model Child {
  parent: Parent;
}

model Endless {
  again: Endless;
}

@route("/deep")
interface Deep {
  @get read(): Level1;
  @route("/family") @get family(): {
    child: Child;
    parent: Parent;
  };
  @route("/endless") @get endless(): Endless;
}

@route("/everything")
interface All {
  @get read(): Everything;
}

@route("/orders")
interface Orders {
  @opExample(#{
    returnType: #{
      id: "A-1",
      total: 12.5,
      lines: #[1, 2],
      color: Color.DarkRed,
      size: "huge",
      shape: #{ kind: "square" },
      placed: utcDateTime.fromISO("2026-01-02T03:04:05Z"),
    },
  })
  @get
  read(): Order;

  @opExample(#{ returnType: #{ etag: "v7", body: #{ code: "wrapped" } } })
  @route("/tag")
  @get
  tag(): {
    @header etag: string;
    @body body: Tag;
  };

  @route("/created") @post create(): {
    @statusCode status: 201;
    @header location: url;
    @body body: Tag;
  };

  @route("/range") @get range(): {
    @statusCode
    @minValue(200)
    @maxValue(299)
    status: int32;
  };

  @route("/failing") @get failing(): {
    @statusCode status: 400;
  };
}
