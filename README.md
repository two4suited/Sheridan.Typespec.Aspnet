# Sheridan.Typespec.Aspnet

A [TypeSpec](https://typespec.io) emitter that generates ASP.NET Core servers in C#. It generates Minimal APIs or controllers.

**Status: early development.** From a spec, the emitter writes:

- C# models, enums and unions, with JSON converters, one JSON setup and validation attributes;
- a service interface with result types for your code to implement, with a context that gives it the request;
- Minimal API routes or, with the `controllers` style, controllers, which bind and validate requests, call your services and send their results, with problem details for failures and an OpenAPI document in development;
- authentication handlers and an authorization policy for each operation, applied to its route;
- a solution with a host project that builds and runs, and a stub for each service, registered with dependency injection.

It also sets up [authentication and authorization](website/src/content/docs/authorization.md) from the spec: every operation requires a signed-in caller unless the spec says `@useAuth(NoAuth)`. A [versioned service](website/src/content/docs/versioning.md) gets models and service interfaces for each version, and [`@list` operations](website/src/content/docs/pagination.md) get helpers for page links. [File bodies](website/src/content/docs/files.md) are streamed. Multipart bodies and streaming are not generated yet, and are [planned after 1.0](docs/decisions/0109-move-multipart-and-streaming-after-1-0.md). See the [architecture](docs/architecture.md), the [plan](docs/plan.md) and [issues](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues).

Install it from npm (links to files and issues here need access to the repository):

```bash
npm install --save-dev sheridan-typespec-aspnet
```

Then follow the [quick start](website/src/content/docs/quick-start.md), which takes an empty folder to a running server.

![TypeSpec files become an intermediate model, from which renderers write a C# server in Minimal API or controller style](docs/images/pipeline.png)

## Options

Set these under `options: sheridan-typespec-aspnet:` in `tspconfig.yaml`. All are checked. Today `style`, `openapi`, `project-name`, `root-namespace`, `collection-type`, `host-output-dir`, `scaffold-host`, `scaffold-tests` and `mocks` change the output; `skip-format` takes effect when formatting exists.

| Option | Values | Default |
|---|---|---|
| `style` | `minimal`, `controllers` | `minimal` |
| `project-name` | C# namespace | Service namespace; `ServiceProject` without one; required with several services |
| `root-namespace` | C# namespace | `project-name` |
| `host-output-dir` | Absolute path; use `{project-root}/…`. Must be outside the emitter output folder | `{project-root}/server` |
| `scaffold-host` | `true`, `false` | `true` |
| `scaffold-tests` | `true`, `false` | `false` |
| `mocks` | `true`, `false` | `false` |
| `openapi` | `true`, `false` | `true` |
| `collection-type` | `array`, `enumerable` | `array` |
| `skip-format` | `true`, `false` | `false` |

With `scaffold-host: false`, turning on `scaffold-tests`, `mocks` or `host-output-dir` reports a warning. The defaults are recorded in [ADR 0034](docs/decisions/0034-choose-emitter-option-defaults.md).

Errors and warnings are listed in [diagnostics](website/src/content/docs/diagnostics.md).

To work on it, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
