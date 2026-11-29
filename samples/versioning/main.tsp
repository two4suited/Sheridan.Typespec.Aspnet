import "@typespec/http";
import "@typespec/versioning";

using Http;
using Versioning;

@service
@versioned(Versions)
@useAuth(NoAuth)
namespace Shop;

enum Versions {
  v1,
  v2,
}

model Widget {
  id: string;
  @renamedFrom(Versions.v2, "title") name: string;
  @added(Versions.v2) color?: Color;
  @removed(Versions.v2) legacyCode?: string;
  @madeOptional(Versions.v2) description?: string;
  @typeChangedFrom(Versions.v2, string) quantity: int32;
}

@added(Versions.v2)
enum Color {
  red,
  blue,
}

@route("/widgets")
interface Widgets {
  @get list(): Widget[];
  @get read(@path id: string): Widget;
  @post create(@body body: Widget): Widget;
  @removed(Versions.v2) @delete remove(@path id: string): void;
  @added(Versions.v2)
  @get
  @route("/count")
  count(): int32;
}

/** The version in the query, as the spec declares it. */
@route("/orders")
interface Orders {
  @get list(@query("api-version") apiVersion: Versions): string[];
  @added(Versions.v2)
  @get
  @route("/open")
  open(@query("api-version") apiVersion: Versions): string[];
}

/** The version in a header. */
@route("/carts")
interface Carts {
  @get list(@header("Api-Version") apiVersion: Versions): string[];
}

/** The version in the route. */
@route("/{version}/stock")
interface Stock {
  @get list(@path version: Versions): int32[];
}

/** A hierarchy, a template and a union, which each version has copies of. */
@discriminator("kind")
model Item {
  kind: string;
}

model Book extends Item {
  kind: "book";
  @added(Versions.v2) isbn?: string;
}

@added(Versions.v2)
model Game extends Item {
  kind: "game";
}

model Page<T> {
  items: T[];
}

union Size {
  string,
  small: "small",
  @added(Versions.v2) large: "large",
}

model Shelf {
  items: Page<Item>;
  size: Size;
  limits: Common.Limits;
}

namespace Common {
  model Limits {
    @maxValue(10) count: int32;
  }
}

@route("/shelves")
interface Shelves {
  @get read(): Shelf;
  @put replace(@body shelf: Shelf): Shelf;
}
