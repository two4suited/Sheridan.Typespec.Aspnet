# Sheridan.Typespec.Aspnet

A [TypeSpec](https://typespec.io) emitter that generates ASP.NET Core servers in C#. It generates Minimal APIs or controllers.

From a spec, the emitter writes:

- C# models, enums and unions, with JSON converters, one JSON setup and validation attributes;
- a service interface with result types for your code to implement, with a context that gives it the request;
- Minimal API routes or, with the `controllers` style, controllers, which bind and validate requests, call your services and send their results, with problem details for failures and an OpenAPI document in development;
- authentication handlers and an authorization policy for each operation, applied to its route;
- a check that [refuses cross-site requests](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/minimal-api/#cross-site-requests) to operations that take a form, to those that carry an API key in a cookie, and to a `POST` another site can send with your cookies;
- a solution with a host project that builds and runs, [redirects to HTTPS](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/https/) and sends HSTS outside development, and a stub for each service, registered with dependency injection.

It also sets up [authentication and authorization](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/authorization/) from the spec: every operation requires a signed-in caller unless the spec says `@useAuth(NoAuth)`. Services of one spec that name a scheme alike share its handler until your host [gives a service its own](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/authorization/#several-services). A [versioned service](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/versioning/) gets models and service interfaces for each version, and [`@list` operations](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/pagination/) get helpers for page links. [File bodies](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/files/) are streamed, and [JSON Lines and server-sent events](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/streaming/) are sequences. See the [conformance page](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/conformance/) for what is, the [architecture](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/architecture/) for how, and the [issues](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues).

Read the [documentation](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/), including the [compatibility policy](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/compatibility/).

Install it from npm:

```bash
npm install --save-dev sheridan-typespec-aspnet
```

Then follow the [quick start](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/quick-start/), which takes an empty folder to a running server.

![TypeSpec files become an intermediate model, from which renderers write a C# server in Minimal API or controller style](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/images/pipeline.png)

## Options

Set these under `options: sheridan-typespec-aspnet:` in `tspconfig.yaml`. All are checked, and every option changes the output except `skip-format`, which is deprecated.

| Option | Values | Default |
|---|---|---|
| `style` | `minimal`, `controllers` | `minimal` |
| `project-name` | C# namespace | Service namespace; `ServiceProject` without one; required with several services |
| `root-namespace` | C# namespace | `project-name` |
| `host-output-dir` | Absolute path; use `{project-root}/…`. Must be outside the emitter output folder | `{project-root}/server` |
| `scaffold-host` | `true`, `false` | `true` |
| `scaffold-tests` | `true`, `false` | `false` |
| `generated-folder` | `true`, `false` | `true` |
| `generated-project` | `true`, `false`; `false` needs `scaffold-host: false` | `true` |
| `mocks` | `true`, `false` | `false` |
| `openapi` | `true`, `false` | `true` |
| `collection-type` | `array`, `enumerable` | `array` |
| `service-style` | `service`, `handlers` | `service` |
| `aot` | `true`, `false`; `true` needs `style: minimal` | `false` |
| `skip-format` | Deprecated, with no effect: `true`, `false` | `false` |

`skip-format` is still accepted, so older settings keep working, but setting it to either value reports a warning. It is [removed in 2.0](docs/decisions/0137-deprecate-skip-format.md).

With `generated-folder` and `generated-project` both `false`, the C# files go [into a project of your own](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/regeneration/#generating-into-your-own-project).

With `scaffold-host: false`, turning on `scaffold-tests`, `mocks` or `host-output-dir` reports a warning. The defaults are recorded in [ADR 0034](docs/decisions/0034-choose-emitter-option-defaults.md).

Errors and warnings are listed in [diagnostics](https://brianpsheridan.com/Sheridan.Typespec.Aspnet/diagnostics/).

To work on it, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
