---
title: Versioning
description: Serve several API versions declared with @typespec/versioning.
---

A service marked `@versioned` is generated once for each version, in both styles. Install `@typespec/versioning` beside the emitter.

```typespec
import "@typespec/http";
import "@typespec/versioning";

using Http;
using Versioning;

@service
@versioned(Versions)
namespace Shop;

enum Versions {
  v1,
  v2,
}

model Widget {
  id: string;
  @renamedFrom(Versions.v2, "title") name: string;
  @added(Versions.v2) color?: string;
}

@route("/widgets")
interface Widgets {
  @get list(): Widget[];
  @added(Versions.v2) @get @route("/count") count(): int32;
}
```

## What is generated

Each version has its own namespace, named after the enum member, with its own models, results and service interfaces:

| Version 1 | Version 2 |
|---|---|
| `Shop.V1.IWidgetsService` | `Shop.V2.IWidgetsService`, with `CountAsync` |
| `Shop.V1.Widget`, with `Title` | `Shop.V2.Widget`, with `Name` and `Color` |

Where two members give the same C# name, as `v1_0` and `v10` do, the second namespace is numbered (`V10_2`) with a `name-collision` warning.

Give members names and values that differ by more than letter case: namespaces that clash are merged with numbered names, and routes that clash are an `ambiguous-route` error.

Every type is copied, whether or not it changes, including types declared outside the service. The host has a stub for each interface, in `Services/V1/` and `Services/V2/`, and registers each. To share behaviour between versions, call common code from both services.

`@added`, `@removed`, `@renamedFrom`, `@madeOptional`, `@madeRequired`, `@typeChangedFrom` and `@returnTypeChangedFrom` shape each version as TypeSpec defines them.

## How a request chooses a version

The value of a version is the enum member's value, or its name: `v1` here, or `2024-01-01` for `v1: "2024-01-01"`.

If the spec says nothing, each route starts with the value, after the [server path](/minimal-api/#server-paths): `GET /v1/widgets` and `GET /v2/widgets`. The OpenAPI that TypeSpec writes does not show this prefix, so tell your clients, or declare how the version is sent.

To declare it, use the version enum as the type of one of these:

| Declared as | Example | A request |
|---|---|---|
| Query parameter | `@query("api-version") apiVersion: Versions` | `GET /widgets?api-version=v2` |
| Header | `@header("Api-Version") apiVersion: Versions` | `GET /widgets` with `Api-Version: v2` |
| Path parameter | `@route("/{version}/widgets")` with `@path version: Versions` | `GET /v2/widgets` |
| Server path | `@server("{endpoint}/{version}", "Shop", { endpoint: url, version: Versions })` | `GET /v2/widgets` |

- A query value or header must be required; an optional one is an error. It is compared exactly, and is also passed to the service.
- A path parameter becomes part of the route, so the service takes no input for it.
- A cookie typed as the version enum is an error.
- When routes cannot start with the server path, because servers differ or the path keeps another variable, they start with the version instead.
- Only the version enum counts. A parameter typed `string` is an ordinary input, and the route then starts with the version.
- Declare it on every operation, for example with a shared model that you spread. An operation without it gets the path prefix.

A request that names no version of a route gets 404, not a message about versions ([ADR 0163](/decisions/0163-keep-the-plain-404-for-an-unknown-version/)). No version is the default.

## OpenAPI

Each version has its own document, such as `/openapi/v1.json` and `/openapi/v2.json`, served in Development. Versioned services with the same value, or values that give the same name, share a document. The name is the value in lower case, with other characters than letters, digits, `.`, `_` and `-` written as `-`.

## Two operations on one route

TypeSpec refuses two operations with the same verb and route even when no version has both, with `duplicate-operation`. Mark both `@sharedRoute`:

```typespec
@removed(Versions.v2) @sharedRoute @route("/report") op oldReport(): string;
@added(Versions.v2) @sharedRoute @route("/report") op report(): Widget[];
```

To change only the return type, use `@returnTypeChangedFrom` on one operation instead.
