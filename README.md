# typespec-aspnet

A [TypeSpec](https://typespec.io) emitter that will generate ASP.NET Core servers in C#, as Minimal API or controllers.

**Status: early development.** The emitter currently writes only a placeholder file. See the [architecture](docs/architecture.md), the [plan](docs/plan.md) and [issues](https://github.com/two4suited/openapi.gen.serverside/issues).

## Options

Set these under `options: typespec-aspnet:` in `tspconfig.yaml`. They are accepted and checked now, but have no effect on output until the matching features exist.

| Option | Values | Default |
|---|---|---|
| `style` | `minimal`, `controllers` | `minimal` |
| `project-name` | C# namespace | Service namespace |
| `root-namespace` | C# namespace | `project-name` |
| `host-output-dir` | Absolute path | `{project-root}/server` |
| `scaffold-host` | `true`, `false` | `true` |
| `scaffold-tests` | `true`, `false` | `false` |
| `mocks` | `true`, `false` | `false` |
| `openapi` | `true`, `false` | `true` |
| `collection-type` | `array`, `enumerable` | `array` |
| `skip-format` | `true`, `false` | `false` |

To work on it, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
