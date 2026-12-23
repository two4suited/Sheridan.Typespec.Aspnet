// Compiled so that the .NET tests in test/dotnet/unions.Tests can exercise enums and unions.
import "@typespec/http";

using Http;

@service
@useAuth(NoAuth)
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

// Takes what it does not declare, which the discriminator of a union is not.
model Note {
  text: string;
  ...Record<unknown>;
}

union Animal {
  Dog,
  Cat,
}

union Id {
  string,
  int32,
}

// A base, whose derived model takes what it does not declare.
@discriminator("sort")
model Tally {
  sort: string;
}

model Sum extends Tally {
  sort: "sum";
  ...Record<int32>;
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
  note: Note,
  tally: Tally,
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

model Parcel {
  weight: int32;
}

model Crate extends Parcel {
  slats: int32;
}

model Pallet extends Crate {
  stacked: boolean;
}

// Each base is named before the models extending it.
@discriminated
union Freight {
  parcel: Parcel,
  crate: Crate,
  pallet: Pallet,
  parcels: Parcel[],
  crates: Crate[],
}

@discriminated(#{ envelope: "none" })
union Loose {
  parcel: Parcel,
  crate: Crate,
}

model Holder {
  freight?: Freight;
  loose?: Loose;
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

model Car {
  @visibility(Lifecycle.Read) id: string;
  wheels: int32;
}

model Boat {
  @visibility(Lifecycle.Read) id: string;
  sails: int32;
}

union Vehicle {
  Car,
  Boat,
}

@discriminator("type")
model Machine {
  @visibility(Lifecycle.Read) id: string;
}

model Press extends Machine {
  type: "press";
  force: int32;
}

model Lathe extends Machine {
  type: "lathe";
  @visibility(Lifecycle.Read) hours?: int32;
}

model Garage {
  vehicle: Vehicle;
  machines: Machine[];
}

@route("/garage")
interface Garages {
  @get read(): Garage;
  @post create(@body garage: Garage): void;
}

// A union in an envelope is JSON, though one of its cases is a string.
@route("/echo")
interface Echoes {
  @post echo(@body body: Wrapped): Wrapped;
}
