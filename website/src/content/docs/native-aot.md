---
title: Native AOT
description: Publishing a Minimal API server as a native binary.
---

With `aot: true`, the emitter generates what a server needs to be published with [Native AOT](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/native-aot): a binary that starts fast, uses less memory and needs no .NET runtime.

```yaml
options:
  "sheridan-typespec-aspnet":
    aot: true
```

| What the option does | Why |
|---|---|
| Writes `Serialization/GeneratedJsonContext.cs`, naming every model, enum, union, and the lists, dictionaries and encoded bodies that hold them, and puts it first in the JSON options | Native AOT cannot find how a type is written by reflection |
| Sets `EnableRequestDelegateGenerator` and `EnableConfigurationBindingGenerator` on the generated project | Routes are built, and options bound from configuration, when the project is built, not by reflection when the server starts |
| Sets `IsAotCompatible` on the generated project | A use of reflection that Native AOT cannot follow is a warning, so an error with `-warnaserror` |
| Writes `Validation/ModelsKept.cs`, which keeps the properties of the models | The checks of models held in lists, dictionaries and unions read them |
| Writes JSON results, problems, unions, discriminated models, encoded bodies and the values of parameters with the type information of the options | These used reflection |
| Sets `PublishAot` on the host it scaffolds | `dotnet publish -c Release` writes the binary |
| Refuses `style: controllers`, with `aot-needs-minimal-api` | MVC finds controllers by reflection, and does not support Native AOT |

Without `aot`, what is generated works as before: one change is that the names of an enum in the OpenAPI document are asked of its converter, and the generated JSON helpers fill in the default resolver of options that have none, as the serializer does. With `aot`, `dotnet publish -c Release` in the host writes a native binary. The host is scaffolded once, so a host you already have needs `<PublishAot>true</PublishAot>` in its project file. With `generated-project: false`, add `<EnableRequestDelegateGenerator>`, `<EnableConfigurationBindingGenerator>` and `<IsAotCompatible>` to your own project too.

Where reflection is on, which is everywhere but a native binary, a type the context lacks, such as one of your own, is written as before.

## What works

[`samples/aot`](https://github.com/two4suited/Sheridan.Typespec.Aspnet/blob/main/samples/aot/main.tsp) is published as a native binary by `npm run compile:samples`, which starts it and checks 28 answers: a list, a read and a create; a body or a query that breaks a constraint, refused with `400` and a problem naming the fields; an optional value that cannot be read, refused with a problem naming it; a body of the wrong type and an enum value that is not declared; a merge patch that sets and clears, and one that clears what cannot be cleared; merge patches of two models of one name in two namespaces, and a constraint checked in one; a list in the query and a header; a model held in a dictionary, which the checks reach; a model of a hierarchy told apart by its discriminator, and an unknown one; a union of models, and an unknown case; a body encoded as seconds, and one that is text; a stream of JSON Lines and one of server-sent events; a multipart body, and one that lacks a part; and the OpenAPI document, with the constraints in its schemas.

The samples of authentication, binding, files, models, unions and versioning are also published as native binaries, which are started: each answers a request, or the one that needs a way to sign in from its host stops with the message that says so. Every sample is published without a trimming or AOT warning, and was built, started and tested with `aot: true` on the normal runtime.

## Limits

- Native AOT passed on Ubuntu, Windows and macOS in a run of `.github/workflows/native.yml` on 2026-12-11, which publishes the native samples and runs them. It runs on request, not on pull requests, and the release workflow also publishes them on Linux ([ADR 0178](https://github.com/two4suited/Sheridan.Typespec.Aspnet/blob/main/docs/decisions/0178-name-merge-patch-wrappers-and-check-native-aot-by-system.md)).
- Types of your own, such as the models of a `@useAuth` scheme or a validator, need a `JsonSerializable` entry of your own if they are written as JSON.
- Controllers are not supported, as above.
- An empty optional value, such as `?page-size=`, is taken as left out. Without `aot` it is refused.
- A request that breaks a constraint and also has an optional value that cannot be read is answered for the constraint first.

[ADR 0175](/decisions/0175-support-native-aot-for-minimal-api-output/) records the decision and what was built.
