# Contributing

## Prerequisites

| Tool | Version | Used for |
|---|---|---|
| Node.js | 22.12 or later | Building the emitter. Users of the package need 22.0 or later; contributors need 22.12 for oxlint |
| .NET SDK | 11.0 or later | Building generated code. Not needed yet, as the emitter writes only a placeholder |

Check what you have:

```bash
node --version
```

```bash
dotnet --list-sdks
```

## Set up

Install exactly what the lockfile lists:

```bash
npm ci
```

Run every check:

```bash
npm run check
```

## Scripts

| Script | What it does |
|---|---|
| `npm run build` | Cleans `dist/` and builds with the Alloy compiler |
| `npm run watch` | Rebuilds on change |
| `npm run lint` | Runs oxlint, failing on warnings |
| `npm run format` | Formats with Prettier, including `.tsp` files |
| `npm run format:check` | Fails if anything is unformatted |
| `npm run check:deps` | Fails unless the lockfile holds exactly one `@alloy-js/core` |
| `npm run smoke` | Compiles `samples/placeholder` with the built emitter |
| `npm run check` | Runs `check:deps`, `format:check`, `lint`, `build` and `smoke` |

## Layout

| Path | Contents |
|---|---|
| `src/` | Emitter source. `lib.ts` defines the library, `emitter.tsx` is the entry point |
| `lib/` | TypeSpec files loaded by `import "typespec-aspnet"` |
| `samples/` | Specs used to try the emitter |
| `docs/decisions/` | [Architecture decision records](docs/decisions/README.md) |

## Dependency versions

The Alloy packages are held to the minor version that matches `@typespec/emitter-framework`. Upgrade them together; see [ADR 0016](docs/decisions/0016-pin-alloy-to-the-emitter-framework-version.md).

`package.json` sets `"private": true` so the package cannot be published to npm by accident.
