---
title: Quick start
description: From an empty folder to a running ASP.NET Core server.
---

:::note
Multipart bodies and streaming are not generated yet. See [conformance](/conformance/) for what is.
:::

This takes an empty folder to a server you can call. You need:

- Node.js 22 or later, with npm
- the .NET 11 SDK

## 1. Create a project

```bash
mkdir widgets
```

```bash
cd widgets
```

```bash
npm init -y
```

```bash
npm install --save-dev "@typespec/compiler@^1.18.0" "@typespec/http@^1.18.0" sheridan-typespec-aspnet
```

For a pre-release or a version before `0.2.0`, see [installing from a GitHub release](#install-from-a-github-release).

## 2. Describe the API

Save this as `main.tsp`:

```typespec
import "@typespec/http";

using Http;

@service
@useAuth(NoAuth)
namespace Widgets;

model Widget {
  id: string;
  @minLength(1) name: string;
}

@route("/widgets")
interface Store {
  @get list(): Widget[];
  @post create(@body widget: Widget): Widget;
}
```

`@useAuth(NoAuth)` lets anyone call. Without it, every operation requires a signed-in caller, and the server does not start until you [set up a way to sign in](/authorization/).

Save this as `tspconfig.yaml`:

```yaml
emit:
  - sheridan-typespec-aspnet
options:
  sheridan-typespec-aspnet:
    mocks: true
```

With [`mocks`](/options/), the first version of your services answers with sample data.

## 3. Compile

```bash
npx tsp compile .
```

This writes two things:

| Folder | Contents | Rewritten on compile |
|---|---|---|
| `tsp-output/sheridan-typespec-aspnet/Widgets.Generated/` | The generated library | Yes |
| `server/` | `Widgets.slnx` and the `Widgets.Api` host project | No: each file is created only when missing |

## 4. Run

```bash
dotnet run --project server/Widgets.Api --urls http://localhost:5199
```

This runs the server as in production, over HTTP. At the first request it warns `Failed to determine the https port for redirect`, which is expected here; before you deploy, see [HTTPS](/https/).

## 5. Call it

In another terminal:

```bash
curl http://localhost:5199/widgets
```

```text
[{"id":"string","name":"string"}]
```

A request that breaks the spec is refused before your code runs:

```bash
curl -i -X POST http://localhost:5199/widgets -H "Content-Type: application/json" -d '{"id":"2","name":""}'
```

It answers `400 Bad Request` with the problem in the body.

These commands are for macOS and Linux shells. In Windows PowerShell, use:

```powershell
Invoke-RestMethod http://localhost:5199/widgets
```

```powershell
Invoke-RestMethod -Method Post -ContentType application/json -Body '{"id":"2","name":""}' http://localhost:5199/widgets
```

## 6. Write your service

Open `server/Widgets.Api/Services/StoreService.cs`. The file is yours: replace the sample data with your code, then run the server again. Without `mocks`, a new stub answers `501 Not Implemented` until you write it. `Program.cs` [registers](/service-layer/#registration) the class.

When you change the spec, compile again. [Regeneration](/regeneration/) says what is rewritten and what you change by hand.

## Next steps

- [Controllers](/controllers/) instead of Minimal API: set `style: controllers`. See [samples](/samples/).
- [Service layer](/service-layer/): results, stubs and the request.
- [Authorization](/authorization/): sign callers in, and say who may call.
- [HTTPS](/https/): what the host does with HTTP, also behind a proxy.
- [Options](/options/): folders, names and a test project.

To read the OpenAPI document at `/openapi/v1.json`, run the server in development, for example with the `ASPNETCORE_ENVIRONMENT` variable set to `Development`.

## Without the host

With `scaffold-host: false`, reference `<Name>.Generated.csproj` (`<Name>` is `Widgets` here: your service namespace, or `project-name`) from your own .NET 11 project, call `Add<Name>Api()`, register each service and [validator](/authorization/#api-keys-basic-and-other-http-schemes) and declare the [policies the spec names](/authorization/#policies) when configuring services, and call `Use<Name>Api()` and `Map<Name>Api()` on the app. [Configure the spec's schemes](/authorization/#authentication), or register your own where it declares none. [Enforce HTTPS](/https/#what-a-new-host-does) yourself, as a new host does. See [generated models](/models/) for the JSON settings.

## Install from a GitHub release

Stable versions from `0.2.0` are on npm. Other versions are attached to a GitHub release, which you can download with the [GitHub CLI](https://cli.github.com), signed in with `gh auth login`. [Installing a release](/releases/#installing-a-release) gives the commands.
