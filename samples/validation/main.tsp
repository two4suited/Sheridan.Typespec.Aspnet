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
