---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Support Native AOT for Minimal API output

## Context and Problem Statement

[Issue 55](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/55) asks which of the generated output works under `PublishAot`, including unions and validation, whether a Minimal API sample publishes and runs, and whether controllers are unsupported. The generated code reads and writes JSON with `System.Text.Json` converters, builds routes with `MapGet(path, Delegate)`, and describes the API with `Microsoft.AspNetCore.OpenApi`, all of which use reflection unless told otherwise.

## What the spike found

The `widgets` sample with mocks, which has a result union, validation constraints and an OpenAPI document, was copied and the scaffolded host published with `PublishAot` on macOS arm64 (.NET 11 SDK, ILCompiler 11.0.0). Nothing in the repository was changed. The binary is 16 MB. No other sample was run, and neither Linux nor Windows.

1. **A host publishes and runs, but not as generated.** Three things were needed, none of which is generated today (the first is a setting of the host, which is scaffolded once):
   * `PublishAot` on the host. The spike also set `InvariantGlobalization`, which is not claimed to be needed, and kept `WebApplication.CreateBuilder`: `CreateSlimBuilder`, which the issue names, was not tried.
   * `EnableRequestDelegateGenerator` on the generated project. Without it the generated `MapGet(path, Delegate)` calls are built at run time, and the first request fails with `No coercion operator is defined between types 'StringValues' and 'String'`. With it the trimming and AOT warnings fell from 21 to 11.
   * A `JsonSerializerContext` that names every model, and every list and dictionary of one that a body or result holds, put first in the resolver chain by `JsonSetup.Configure`. Without it a request fails with `JsonTypeInfo metadata for type 'Widgets.WidgetCreate' was not provided`. The context was written by hand here, for five types. System.Text.Json does not generate metadata for a type behind a `[JsonConverter]`, so a context must also list every type that a generated converter reads or writes through `JsonSerializer`: the cases of a union, the `T` of `Optional<T>` and `OptionalNullable<T>`, the `T` of an encoded body, the items and values of lists and dictionaries read by a converter, the derived types of a discriminated hierarchy, and values of parameters and headers. None of those paths runs in the widgets sample.
2. **What then works, run against the binary:** a list, a read and a create answer `200` and `201` with the right bodies; a body that breaks `@minLength`, `@maxLength` and `@minValue` is refused with `400` and a problem naming `Name` and `Weight`; a query that breaks `@minValue` is refused with `400`; a body of the wrong type is refused; and the OpenAPI document is served at `/openapi/v1.json` in Development, with the constraints in its schemas. So the constraints on bodies and query parameters, which use ASP.NET Core's source-generated validation with the generated attributes, work as in the widgets sample, and the OpenAPI transformer runs. The `ModelsWithin` walk of the generated validation, which reads properties by reflection to check models in dictionaries, unions and lists, is not reached by that sample and was not tested.
3. **What still warns, 11 warnings in the widgets sample:** the writer of problem details (`WriteAsJsonAsync(object, Type)`), `EncodedBodyFactory` and `EncodedBodyConverter` (`MakeGenericType`, `JsonSerializer.Serialize<T>` and `Deserialize<T>`, for bodies with an encoding), and `ListNames` of the OpenAPI transformer (`Type.GetProperty`). The sample ran with them, but a feature that reaches one of them may fail.
4. **Results are fine and unions of models are not.** A result union is checked by the compiler and has no run-time cost, so the widgets results ran. The `unions` sample published with 27 warnings: 16 from the generated converters of `Freight`, `Inline`, `Loose` and `Wrapped`, which call `JsonSerializer` by reflection, and the rest from the encoded bodies, the problem writer and `ListNames`. It was published without a context and not run, so that unions of models fail or work once the cases are in a context is inferred from the warnings and not shown.
5. **Controllers are unsupported.** The controllers output of the same sample published with 101 warnings, 80 of them inside MVC, and the binary answered `404` on `/widgets`, as MVC finds its controllers by reflection. ASP.NET Core says the same of MVC.

## Considered Options

* An `aot` option, off by default, that generates a `JsonSerializerContext`, sets `EnableRequestDelegateGenerator` on the generated project and `PublishAot` on a new host, rewrites the code that calls `JsonSerializer` by reflection to use the context, and refuses `style: controllers`
* Always generate the context and `EnableRequestDelegateGenerator`, and leave `PublishAot` to the host
* Do not support Native AOT

## Decision Outcome

Chosen option: "An `aot` option, off by default", because the owner asked for it to be built. It is released in steps, each leaving the default as it is:

1. The `aot` option; a `JsonSerializerContext` that lists the models and enums, the lists and dictionaries that bodies and results hold, and every other type that a generated converter reaches (the emitter knows them all); `EnableRequestDelegateGenerator` on the generated project; `PublishAot` on a host that is scaffolded with the option; and a diagnostic that refuses `style: controllers` with it. A sample is published and run by `compile:samples`, which checks its routes, validation and errors.
2. What still warns, rewritten without reflection: the problem-details writer, the encoded bodies, `ListNames`, `OptionalFactory`, the discriminator, list, dictionary and enum converters, the `ModelsWithin` walk, the header and parameter reads that use the default options (`parameters.ts`) and the body formats. Then `IsAotCompatible` on the generated project, so that a warning is a build error with `-warnaserror`.
3. The converters of unions of models, with a sample of them run.
4. Authentication, files, binding and versioning samples published and run, which this spike did not try.

Hosts are scaffolded once, so the option sets `PublishAot` only on a host it creates: an existing host adds it, and with `generated-project: false` the host also sets `EnableRequestDelegateGenerator`, as the documentation says.

### Consequences

* Good, because a Minimal API server would start faster and use less memory, and could be deployed without a runtime.
* Good, because the work leaves what is generated without the option as it is.
* Bad, because the context lists types, so one that no converter or body names is left out, which fails at run time and not at build time, unless it is tested.
* Bad, because a sample is published and run by `compile:samples`, and a warning-free build under AOT constrains later generated code.

## More Information

The spike changed only copies of generated output, under the scratchpad, and no emitter code. The ILCompiler prints `xcode-select: error` on a machine without Xcode, and still links.

## What was built

Step 1 is [issue 320](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/320), steps 2 to 4 are [issue 322](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/322).

* The problem writer, the typed JSON results, the converters of unions and discriminated models, `Optional<T>`, `EncodedBody<…>`, additional properties, delimited lists and the readers of parameters use `JsonValues`, which asks the options for type information. The two converter factories that made generic converters with `MakeGenericType` are gone: the converters are named by attribute, as open generic types.
* The checks of what lists, dictionaries and unions hold read the properties of models by reflection, so `Validation/ModelsKept.cs` keeps them with `DynamicDependency`, and the native sample shows the check working. Options are bound from configuration by the binding generator.
* `IsAotCompatible` is set on the generated project. With `aot`, every sample is published without a warning, and `compile:samples` runs the `aot` sample as a native binary with 19 checks, and starts the native binary of the samples of authentication, binding, files, models, unions and versioning.
* Left, in [issue 325](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/325): generic merge-patch wrappers named in the context, so that the same name in several namespaces or versions cannot lose the metadata of one; and Linux and Windows.

