---
title: Coming from http-server-csharp
description: Moving from Microsoft's alpha emitter, @typespec/http-server-csharp.
---

[`@typespec/http-server-csharp`](https://typespec.io/docs/emitters/servers/http-server-csharp/reference/emitter/) is Microsoft's C# server emitter, an alpha. This emitter is separate and shares no code with it, so moving means generating a new server and carrying your service code across. This page compares it as of version `0.58.0-alpha.34`; check its documentation for later changes.

## Before you start

- This emitter targets **.NET 11** only.
- Minimal API is the default. For controllers, set [`style: controllers`](/options/).

## Steps

1. Replace the emitter in `package.json` and `tspconfig.yaml` with `sheridan-typespec-aspnet`.
2. Compile into a new, empty host folder ([`host-output-dir`](/options/)), so that nothing of the old project is mixed in.
3. For each stub in `<Name>.Api/Services/`, move your business logic into its methods. The interfaces and result types differ, so signatures need changing: each operation [returns a result](/service-layer/) naming the response sent.
4. [Set up authentication](/authorization/): every operation requires a signed-in caller unless the spec says `@useAuth(NoAuth)`. A host with no way to sign in does not start.
5. Build, and compare the OpenAPI document and your tests with the old server.

## Options

| `http-server-csharp` | Here |
|---|---|
| `emitter-output-dir` | `emitter-output-dir`, TypeSpec's own setting |
| `project-name` (default `ServiceProject`) | `project-name` (default: your service namespace) |
| `collection-type` | `collection-type`, with the same values |
| `emit-mocks` | `mocks: true` fills new stubs with sample data. Stubs are part of the host, so mocks without a host have no equivalent. `scaffold-host: false` writes neither |
| `output-type: models` | No equivalent: services and routes are generated too |
| `overwrite` | No equivalent: host files are created once. Delete one to have it written again |
| `use-swaggerui`, `openapi-path` | No Swagger UI. [`openapi`](/options/) serves a document in development |
| `http-port`, `https-port` | No equivalent: change `applicationUrl` in the host's `Properties/launchSettings.json`, or set the address in your host, and see [the HTTPS port](/https/#the-https-port) |
| `skip-format` | Leave it out. It is [deprecated](/options/): accepted with a warning, has no effect, and is removed in 2.0 |
