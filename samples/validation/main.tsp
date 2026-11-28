// Compiled so that the .NET tests in test/dotnet/validation.Tests can check every constraint.
import "@typespec/http";

using Http;

@service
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

@route("/things")
interface Things {
  @post create(@body thing: Thing): void;
  @patch update(@body patch: MergePatchUpdate<Thing>): void;
}
