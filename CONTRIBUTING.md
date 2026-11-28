# Contributing

## Prerequisites

| Tool | Version | Used for |
|---|---|---|
| Node.js | 22.12 or later | Building the emitter. Users of the package need 22.0 or later; contributors need 22.12 for oxlint and Vitest |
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
| `npm test` | Builds, then runs the tests in `test/` |
| `npm run test:watch` | Reruns tests on change. Keep `npm run watch` running too, as tests use the built emitter |
| `npm run typecheck:test` | Type checks the tests |
| `npm run smoke` | Compiles `samples/placeholder` with the built emitter |
| `npm run check` | Runs `check:deps`, `format:check`, `lint`, `test`, `typecheck:test` and `smoke` |

## Layout

| Path | Contents |
|---|---|
| `test/` | Tests and the helpers in `tester.ts` and `utils.ts`. Expected files live in `test/snapshots/` |
| `src/` | Emitter source. `lib.ts` defines the library, `emitter.tsx` is the entry point |
| `lib/` | TypeSpec files loaded by `import "typespec-aspnet"` |
| `samples/` | Specs used to try the emitter |
| `docs/decisions/` | [Architecture decision records](docs/decisions/README.md) |

## Tests

Tests compile a spec in memory and check the emitted files and diagnostics. Use `emit` and `getFile` for output, and `EmitterTester.diagnose` for diagnostics.

To accept changed snapshots, run `npx vitest run --update` after a build, then review the diff.

## Dependency versions

The Alloy packages are held to the minor version that matches `@typespec/emitter-framework`. Upgrade them together; see [ADR 0016](docs/decisions/0016-pin-alloy-to-the-emitter-framework-version.md).

`package.json` sets `"private": true` so the package cannot be published to npm by accident.
