---
title: Quick start
description: Install the emitter and compile a spec.
---

:::caution[Early development]
Compiling writes a [Minimal API](/minimal-api/) server that calls your services, and a host that [registers](/service-layer/#registration) a [stub](/service-layer/#stubs) for each one. With `style: controllers` it writes [controllers](/controllers/) instead. Every operation [requires a signed-in caller](/authorization/) unless the spec allows anonymous calls.
:::

You need Node.js 22 or later, a TypeSpec project with `@typespec/compiler` and `@typespec/http` 1.18.

## Install

Add the emitter to your project from npm. For pre-releases and versions before `0.2.0`, see [installing a release](/releases/#installing-a-release).

```bash
npm install --save-dev sheridan-typespec-aspnet
```

## Compile

```bash
npx tsp compile . --emit sheridan-typespec-aspnet
```

This writes two things:

| Folder | Contents | Rewritten on compile |
|---|---|---|
| `tsp-output/sheridan-typespec-aspnet/<Name>.Generated/` | The generated library | Yes |
| `server/` | `<Name>.slnx` and the `<Name>.Api` host project | No: each file is created only when missing |

`<Name>` is your service namespace, or `project-name`. See [Options](/options/) to change the folders, to add a test project with `scaffold-tests`, or to turn the host off with `scaffold-host`.

## Build and run

You need the .NET 11 SDK. Compile the spec first, as the solution refers to the generated project:

```bash
dotnet run --project server/<Name>.Api
```

The server starts and maps your [routes](/minimal-api/), which call your services. Where the spec declares no authentication, it starts only once you [register a way to sign in](/authorization/#a-spec-that-declares-no-authentication), or the spec says `@useAuth(NoAuth)`. Where it declares some, [configure it](/authorization/#authentication) first, and declare any [policies it names](/authorization/#policies). A stub answers `501 Not Implemented` until you write it, or sample data with [`mocks`](/options/). Write your services starting from the stubs in `<Name>.Api/Services/`, which `Program.cs` [registers](/service-layer/#registration).

If you keep `tsp-output` out of source control, run `tsp compile` before `dotnet build`, locally and in CI. If you move the output folder, correct the project reference in `server/<Name>.Api/<Name>.Api.csproj`. If you change the root namespace, update the `using` lines and the `global::` type names in `Program.cs` and in each stub. Renaming the project creates a new solution and host beside the old ones: move your code across. A host file you delete is created again.

When the spec drops something, the next compile deletes the generated files for it. Files you add are not deleted, so keep your code out of the generated folder anyway. After renaming the project, delete the old `<Name>.Generated` and `<Name>.Api` folders and `<Name>.slnx` yourself.

## Without the host

With `scaffold-host: false`, reference `<Name>.Generated.csproj` from your own .NET 11 project, call `Add<Name>Api()`, register each service and [validator](/authorization/#api-keys-and-basic-authentication) and declare the [policies the spec names](/authorization/#policies) when configuring services, and call `Use<Name>Api()` and `Map<Name>Api()` on the app. [Configure the spec's schemes](/authorization/#authentication), or register your own where it declares none. See [generated models](/models/) for the JSON settings.
