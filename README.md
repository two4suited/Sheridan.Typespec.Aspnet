# Sheridan.Typespec.Aspnet

A [TypeSpec](https://typespec.io) emitter that will generate ASP.NET Core servers in C#, as Minimal API or controllers.

**Status: early development.** Controllers are not generated yet. The emitter writes C# models, enums and unions, with JSON converters, one JSON setup and validation attributes, and service interfaces with result types for your code to implement, with a context that gives it the request. It also creates a solution with a host project that builds, and a stub implementing each service interface, registered with dependency injection. With the `minimal` style it maps the routes of the spec, binds and validates requests, calls your services and sends their results. Failures get problem details, and an OpenAPI document is served in development. See the [architecture](docs/architecture.md), the [plan](docs/plan.md) and [issues](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues).

Install it from npm (links to files and issues here need access to the repository):

```bash
npm install --save-dev sheridan-typespec-aspnet
```

![Planned design: TypeSpec files become an intermediate model, from which renderers write a C# server in Minimal API or controller style](docs/images/pipeline.png)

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
