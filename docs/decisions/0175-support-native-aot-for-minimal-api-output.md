---
status: proposed
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Support Native AOT for Minimal API output

## Context and Problem Statement

[Issue 55](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/55) asks which of the generated output works under `PublishAot`, including unions and validation, whether a Minimal API sample publishes and runs, and whether controllers are unsupported. The generated code reads and writes JSON with `System.Text.Json` converters, builds routes with `MapGet(path, Delegate)`, and describes the API with `Microsoft.AspNetCore.OpenApi`, all of which use reflection unless told otherwise.

## What the spike found

The `widgets` sample with mocks, which has a result union, validation constraints and an OpenAPI document, was copied and the scaffolded host published with `PublishAot` on macOS arm64 (.NET 11 SDK, ILCompiler 11.0.0). Nothing in the repository was changed. The binary is 18 MB. No other sample was run, and neither Linux nor Windows.

1. **A host publishes and runs, but not as generated.** Three things were needed, the first of which the scaffold lacks:
   * `PublishAot` on the host.
   * `EnableRequestDelegateGenerator` on the generated project. Without it the generated `MapGet(path, Delegate)` calls are built at run time, and the first request fails with `No coercion operator is defined between types 'StringValues' and 'String'`. With it the trimming and AOT warnings fell from 21 to 11.
   * A `JsonSerializerContext` that names every model, and every list and dictionary of one that a body or result holds, put first in the resolver chain by `JsonSetup.Configure`. Without it a request fails with `JsonTypeInfo metadata for type 'Widgets.WidgetCreate' was not provided`. The context was written by hand here, for five types.
2. **What then works, run against the binary:** a list, a read and a create answer `200` and `201` with the right bodies; a body that breaks `@minLength`, `@maxLength` and `@minValue` is refused with `400` and a problem naming `Name` and `Weight`; a query that breaks `@minValue` is refused with `400`; a body of the wrong type is refused; and the OpenAPI document is served at `/openapi/v1.json` in Development, with the constraints in its schemas. So validation, which uses ASP.NET Core's source-generated validation with the generated attributes, works, and the OpenAPI transformer runs.
3. **What still warns, 11 warnings in the widgets sample:** the writer of problem details (`WriteAsJsonAsync(object, Type)`), `EncodedBodyFactory` and `EncodedBodyConverter` (`MakeGenericType`, `JsonSerializer.Serialize<T>` and `Deserialize<T>`, for bodies with an encoding), and `ListNames` of the OpenAPI transformer (`Type.GetProperty`). The sample ran with them, but a feature that reaches one of them may fail.
4. **Results are fine and unions of models are not.** A result union is checked by the compiler and has no run-time cost, so the widgets results ran. The `unions` sample published with 27 warnings: the generated converters of `Freight`, `Inline`, `Loose` and `Wrapped` call `JsonSerializer` by reflection. That sample was published and not run.
5. **Controllers are unsupported.** The controllers output of the same sample published with 101 warnings, 80 of them inside MVC, and the binary answered `404` on `/widgets`, as MVC finds its controllers by reflection. ASP.NET Core says the same of MVC.

## Considered Options

* An `aot` option, off by default, that generates a `JsonSerializerContext`, sets `EnableRequestDelegateGenerator` and the host's `PublishAot`, rewrites the code that calls `JsonSerializer` by reflection to use the context, and refuses `style: controllers`
* Always generate the context and `EnableRequestDelegateGenerator`, and leave `PublishAot` to the host
* Do not support Native AOT

## Decision Outcome

Not decided: the owner chooses. The recommendation is the first option, in steps that can be released one at a time, each leaving the default as it is:

1. The `aot` option, the `JsonSerializerContext` for models, lists, dictionaries and result bodies, `EnableRequestDelegateGenerator`, `PublishAot` and `IsAotCompatible` on the projects, and a diagnostic that refuses `style: controllers` with it. A sample published and run in CI on Linux, with `--warn-as-error` once the warnings are gone.
2. The problem-details writer, the encoded bodies and `ListNames` rewritten without reflection.
3. The converters of unions, using the `JsonTypeInfo` of the context for their cases, and a sample of them run.
4. Authentication, files, binding and versioning samples published and run, which this spike did not try.

### Consequences

* Good, because a Minimal API server would start faster and use less memory, and could be deployed without a runtime.
* Good, because the work leaves what is generated without the option as it is.
* Bad, because the context lists every type, so a model nobody names in a body is left out, which fails at run time and not at build time, unless it is tested.
* Bad, because a second published sample runs in CI, and a warning-free build under AOT constrains later generated code.

## More Information

The spike changed only copies of generated output, under the scratchpad, and no emitter code. The ILCompiler prints `xcode-select: error` on a machine without Xcode, and still links.
