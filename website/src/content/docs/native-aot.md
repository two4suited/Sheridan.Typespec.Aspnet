---
title: Native AOT
description: Publishing a Minimal API server as a native binary.
---

:::caution
Native AOT is a first step. The generated server publishes and runs, with the limits below. The warnings that remain are listed, and a spec that reaches one may fail when it is used, so publish and test your own server before relying on it.
:::

With `aot: true`, the emitter generates what a server needs to be published with [Native AOT](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/native-aot): a binary that starts fast, uses less memory and needs no .NET runtime.

```yaml
options:
  "sheridan-typespec-aspnet":
    aot: true
```

| What the option does | Why |
|---|---|
| Writes `Serialization/GeneratedJsonContext.cs`, naming every model, enum, union, and the lists and dictionaries of them, and puts it first in the JSON options | Native AOT cannot find how a type is written by reflection |
| Sets `EnableRequestDelegateGenerator` on the generated project | Routes are built when the project is built, not by reflection when the server starts |
| Sets `PublishAot` on the host it scaffolds | `dotnet publish -c Release` writes the binary |
| Refuses `style: controllers`, with `aot-needs-minimal-api` | MVC finds controllers by reflection, and does not support Native AOT |

Without `aot`, what is generated is the same, except that the names of an enum in the OpenAPI document are asked of its converter and not found by reflection. With it, `dotnet publish -c Release` in the host writes a native binary. The host is scaffolded once, so a host you already have needs `<PublishAot>true</PublishAot>` in its project file. With `generated-project: false`, add `<EnableRequestDelegateGenerator>true</EnableRequestDelegateGenerator>` to your own project too.

Where reflection is on, which is everywhere but a native binary, a type the context lacks, such as one of your own, is written as before.

## What works

[`samples/aot`](https://github.com/two4suited/Sheridan.Typespec.Aspnet/blob/main/samples/aot/main.tsp) is published as a native binary by `npm run compile:samples`, which starts it and checks what it answers: a list, a read and a create; a body or a query that breaks a constraint, refused with `400` and a problem naming the fields; a body of the wrong type and an enum value that is not declared, refused; and the OpenAPI document, with the constraints in its schemas. Every other sample was also built, started and tested with `aot: true`, on the normal runtime.

## What does not yet

Publishing reports warnings, and what they name may fail in a native binary. The sample has 10:

- the writer of problem details, and bodies whose values are encoded (`@encode`), which use reflection to build their converters
- the converters of unions of models, of the properties of a merge patch, and of lists and dictionaries of types that need one, which call `JsonSerializer` by reflection, as far as the source shows. The `aot` sample has none of them, and a native binary of a spec that does has not been run
- the checks of `ModelsWithin`, which read properties by reflection
- reading and writing the values of parameters and headers, delimited lists, additional properties, and the options of cross-site requests, which use `JsonSerializer` or configuration binding by reflection
- the properties of a merge patch hold their value in a generic type that the context does not name, so a spec with merge patches of types of one name in several namespaces or versions may lack the metadata of one of them, which the compiler reports as `SYSLIB1031`

[ADR 0175](/decisions/0175-support-native-aot-for-minimal-api-output/) lists the steps left: these warnings rewritten without reflection, then `IsAotCompatible`, which makes a warning an error, and samples of authentication, files, binding and versioning published and run.
