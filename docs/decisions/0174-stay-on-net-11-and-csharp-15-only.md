---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Stay on .NET 11 and C# 15 only

## Context and Problem Statement

The emitter targets `net11.0` and C# 15 only ([plan](../plan.md)): every result is a C# `union` ([ADR 0009](0009-use-union-types-for-service-results.md)). .NET 10 is the long-term support release, and its SDK has C# 14, which has no `union`. [Issue 56](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/56) asks how results can be shaped without unions, how that fits the current target, and what stops the generated code from building on .NET 10.

## What the spike found

The widgets sample, generated as it is, was copied and built with `<TargetFramework>net10.0</TargetFramework>` and the 10.0 packages, using the .NET 11 SDK. Only that sample was tried, and only the library was built: no host ran on a .NET 10 runtime, as the only runtime installed here is 11, and no sample's tests ran.

1. **Unions cannot be parsed.** With the default C# 14 every `public union` is a syntax error. With `LangVersion` `preview` it parses, but the compiler needs `System.Runtime.CompilerServices.UnionAttribute` and `IUnion`, which .NET 11 holds and .NET 10 lacks. Declaring them would still need a C# 15 compiler, so a host on the .NET 10 SDK is no better off.
2. **A class hierarchy replaces a result with few changes to code that builds or matches cases.** `public abstract record R { private protected R() { } public sealed record Ok(...) : R; }` holds the same nested case records as the union. Code that returns `new R.Ok(...)`, builds `Task.FromResult<R>(...)` or matches `R.Ok ok` reads the same. All five results of the widgets sample built this way. A union is a value type and a hierarchy is a reference type, so a handler could return `null`, which a union cannot hold, and code that reads `result.Value` (from `IUnion`) would not build. A record also has a copy constructor that the `private protected` constructor does not close, so a type in another assembly may still derive from it.
3. **Exhaustiveness is lost.** The compiler checks that a `switch` over a union names every case, and does not over a hierarchy. The generated `switch` over a result then gets warning `CS8509` (five, in the widgets sample, which fail a build with warnings as errors) and needs a `_ => throw` arm. A developer's own `switch` is no longer checked for a missing case. The `services.Tests` project and the `requireExhaustiveResults` check of the samples rely on it: its `switch` has no discard arm and the check passes only when `CS8509` appears for a missing case, so over a hierarchy the normal build would fail and the check would pass whatever it was given, and both would have to be rewritten or dropped.
4. **Other unions are `public union` as well, and are harder to replace.** Every union of the spec whose cases have different C# types ([choices.ts](../../src/render/shared/choices.ts)), discriminated or not, has cases that are models, but also scalars and literals, as `union Id { string, int32 }` in the `unions` sample, built with `new Id("a")`. A hierarchy cannot make `string` or an existing model a case, so it needs a wrapper record for each case, or models that derive from the union, which fails when a model is in two unions. That changes how a developer builds and matches such a union, which results do not. The converters are typed on the union, validation looks for `IUnion` (`Validation/Attributes.cs`), and a union that is not discriminated is written by System.Text.Json 11 itself, so a hierarchy needs converters for it too. Removing the `IUnion` lines made the widgets sample build, but it has no such union, so none of this was tried.
5. **The OpenAPI transformer uses what .NET 11 has.** `Documentation/OpenApi.cs` names `JsonTypeInfoKind.Union` and `UnionCases` of System.Text.Json 11, and `IOpenApiMediaType`, which `Microsoft.AspNetCore.OpenApi` 11 (with Microsoft.OpenApi 3) has and 10 (with Microsoft.OpenApi 2) does not. With the first two removed, the sample built.
6. **Packages.** The generated project names 11.0 versions of `Microsoft.AspNetCore.OpenApi`, JWT bearer and `Microsoft.Bcl.Cryptography`. The advisory behind [ADR 0171](0171-pin-the-cryptography-package-of-the-jwt-bearer-reference.md) lists 10.0.0 to 10.0.15 as vulnerable, so the version for .NET 10 has to be found.

## Considered Options

* Stay on .NET 11 only
* Add a `target-framework` option (`net11.0` by default, or `net10.0`) that makes results, and unions of models, class hierarchies, and the transformer and packages follow the target
* Keep unions on .NET 10, with the missing types declared and `LangVersion` set to `preview`

## Decision Outcome

Chosen option: "Stay on .NET 11 only", because the owner decided not to support .NET 10. The spike shows what supporting it would cost: results and unions of models as class hierarchies, with no compiler check that a `switch` names every case, a second version of the OpenAPI transformer and of the validation code, packages found for each target, and every sample built twice. The emitter keeps C# 15 unions, and `net11.0` is the only target.

The recommended path, were it taken up later, was a `target-framework` option in steps released one at a time: result hierarchies with `_ => throw` arms in the generated switches; a hierarchy with wrapper cases and converters for the other unions; the transformer and the package versions for each target; and a sample run on a .NET 10 runtime in CI. A new record would supersede this one.

The third option is rejected as well: it keeps a C# 15 compiler as a requirement, so it does not serve a developer who builds with the .NET 10 SDK.

### Consequences

* Good, because the generated code, its tests and its documentation have one target, and results keep the compiler's check that every case is handled.
* Bad, because a project on the .NET 10 SDK cannot use the emitter, and must wait for a .NET 11 release or choose another one.

## More Information

The spike ran the widgets sample only. The owner decided not to support .NET 10 after reading it.
