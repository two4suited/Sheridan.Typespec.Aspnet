// Compiled so that the .NET tests in test/dotnet/unions.Tests can exercise enums and unions.
import "@typespec/http";

using Http;

@service
namespace Unions;

enum Color {
  Red,
  DarkRed: "dark-red",
}

enum Priority {
  Low: 1,
  High: 10,
}

union Size {
  small: "s",
  other: string,
}

model Dog {
  bark: string;
}

model Cat {
  lives: int32;
}

union Animal {
  Dog,
  Cat,
}

union Id {
  string,
  int32,
}

@discriminated
union Wrapped {
  dog: Dog,
  text: string,
}

@discriminated(#{ envelope: "none", discriminatorPropertyName: "type" })
union Inline {
  dog: Dog,
  cat: Cat,
}

@discriminator("kind")
model Pet {
  kind: string;
  name: string;
}

model Hound extends Pet {
  kind: "hound";
  tricks: int32;
}

@discriminator("type")
model Shape {
  kind: string;
}

model Round extends Shape {
  type: "round";
}

@discriminator("kind")
model Animalia {
  kind: string;
}

model Mammal extends Animalia {
  fur: boolean;
}

model Fox extends Mammal {
  kind: "fox";
}

model BaseThing {
  id: string;
}

model Barker extends BaseThing {
  bark: string;
}

model Liver {
  id: string;
  lives: int32;
}

union Beast {
  Liver,
  Barker,
}

union Open {
  "ToString",
  "Value",
  "From",
  string,
}

model Holder {
  shape?: Shape;
  animalia?: Animalia;
  beast?: Beast;
  open?: Open = "Value";
  color?: Color = Color.DarkRed;
  fixed: Color.Red;
  priority?: Priority = Priority.High;
  size: Size;
  choice: "on" | "off";
  maybe: Color | null;
  animal?: Animal;
  id?: Id;
  wrapped?: Wrapped;
  inline?: Inline;
  pet?: Pet;
  hound?: Hound;
}

@get
op read(): Holder;
