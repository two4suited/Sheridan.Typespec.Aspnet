# Contributing

## Prerequisites

| Tool | Version | Used for |
|---|---|---|
| Node.js | 22.12 or later, on 22, 24, or 26 and up | Building the emitter. Users of the package need 22.0 or later; contributors need 22.12 for oxlint and Vitest, which does not support Node 23 or 25 |
| .NET SDK | 11.0, pinned by `global.json` | Building generated code. `dotnet` must be on your `PATH` |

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
| `npm run test:update` | Builds, then rewrites changed snapshots |
| `npm run typecheck:test` | Type checks the tests |
| `npm run smoke` | Compiles `samples/placeholder` with the built emitter |
| `npm run compile:samples` | Emits every sample, then builds and tests the C# with warnings as errors. Build the emitter first |
| `npm run check` | Runs `check:deps`, `format:check`, `lint`, `test`, `typecheck:test` and `smoke` |

## Layout

| Path | Contents |
|---|---|
| `test/` | Tests and the helpers in `tester.ts` and `utils.ts`. Expected files live in `test/snapshots/` |
| `src/` | Emitter source. `lib.ts` defines the library, `emitter.tsx` is the entry point |
| `lib/` | TypeSpec files loaded by `import "typespec-aspnet"` |
| `samples/` | Specs compiled by CI. A matching `test/dotnet/<sample>.Tests` project tests the generated code |
| `website/` | The documentation site |
| `docs/architecture.md` | [Design and generated-code conventions](docs/architecture.md) |
| `spikes/` | Throwaway experiments kept as evidence |
| `docs/decisions/` | [Architecture decision records](docs/decisions/README.md) |

## Continuous integration

Pull requests run `npm run check` and `npm run compile:samples`. To cover a new kind of output, add a spec folder under `samples/`.

## Tests

Tests compile a spec in memory and check the emitted files and diagnostics. Use `emit` and `getFile` for output, and `EmitterTester.diagnose` for diagnostics.

Tests stop with an error if the build is older than the source.

To accept changed snapshots, run `npm run test:update`, then review the diff. A missing snapshot is written on the first local run, and fails when `CI=true`.

## Documentation site

The site is in `website/` and has its own dependencies. It is built and link-checked, not hosted ([ADR 0026](docs/decisions/0026-build-the-documentation-site-without-hosting.md)). It needs Node.js 22.23.4 or later.

```bash
cd website
npm ci
npm run build
```

`npm run dev` serves the site locally. Diagrams in `docs/images/` are drawn by `npm run diagrams`; run `npm run sync` afterwards. In the Claude desktop app, the `docs-site` entry in `.claude/launch.json` starts it in the browser pane, after `npm ci`; the entry uses `env`, so it needs macOS or Linux. The architecture document, decision records, release notes and the README's option table are copied in at build time ([ADR 0037](docs/decisions/0037-generate-site-pages-from-repository-documents.md)); edit them where they are. After changing one while `npm run dev` runs, run `npm run sync`.

## Pull requests

Every change lands through a pull request ([ADR 0013](docs/decisions/0013-review-pull-requests-with-opus.md)).

1. Branch from `main`. Run `npm run check` before pushing; add `npm run compile:samples` when output changes.
2. Update the documentation for any new or changed feature ([ADR 0038](docs/decisions/0038-update-documentation-with-every-feature.md)). Open the pull request, saying what was checked and what was not. Use `Closes #N` only when the issue's "Done when" is met.
3. Start a Claude Opus review from a Claude Code session ([ADR 0024](docs/decisions/0024-run-pull-request-reviews-from-sessions.md)).
4. Handle every finding ([ADR 0036](docs/decisions/0036-resolve-review-findings-before-merge.md)):

   | Severity | Before merging |
   |---|---|
   | Significant: reviewers call these must fix, should fix, high or medium | Fix it, or open an issue for it and say why it can wait |
   | Minor: low or nit | Fix it, or say that it is not being fixed |

   A security problem or a broken build is always fixed first.

5. Comment the review result on the pull request: what was found, fixed, and left.
6. Merge only when CI passes. The repository's plan does not allow requiring this, so check it yourself.
7. Delete the branch. GitHub removes the remote one on merge ([ADR 0018](docs/decisions/0018-delete-branches-after-merge.md)).

## Releases

See [the release process](docs/releases/README.md).

## Dependency versions

The Alloy packages are held to the minor version that matches `@typespec/emitter-framework`. Upgrade them together; see [ADR 0016](docs/decisions/0016-pin-alloy-to-the-emitter-framework-version.md).

`package.json` sets `"private": true` so the package cannot be published to npm by accident.
