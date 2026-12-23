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
| `npm run build` | Cleans `dist/` and compiles with TypeScript |
| `npm run watch` | Rebuilds on change |
| `npm run lint` | Runs oxlint, failing on warnings |
| `npm run format` | Formats with Prettier, including `.tsp` files |
| `npm run format:check` | Fails if anything is unformatted |
| `npm test` | Builds, then runs the tests in `test/` |
| `npm run test:watch` | Reruns tests on change. Keep `npm run watch` running too, as tests use the built emitter |
| `npm run test:update` | Builds, then rewrites changed snapshots |
| `npm run typecheck:test` | Type checks the tests |
| `npm run smoke` | Compiles `samples/placeholder` with the built emitter, failing on warnings |
| `npm run compile:samples` | Emits every sample with and without mocks, and again in the `controllers` style, running the same tests, failing on a TypeSpec warning that is not suppressed, builds its scaffolded solution and starts the host (except `auth`, whose host must declare policies first, and `closed` and `mixed`, whose hosts must bring or name a way to sign in), then builds and tests the C# and its stubs with warnings as errors. For the `services` sample it also runs the scaffolded test project and checks that a switch missing a case fails to build. The `widgets` sample is tested through its scaffolded host, and the `openapi` sample compares the served document with `@typespec/openapi3`. Build the emitter first. A scaffolded project that arrives without its reference, or changes before or during the build, is written again or put back, with a warning ([ADR 0120](docs/decisions/0120-restore-changed-sample-projects.md)). Name samples to run only those, as in `npm run compile:samples -- binding petstore`. Samples run side by side, each with its own copy of the test projects under `tsp-output/dotnet/`; set `SAMPLE_JOBS` to change how many run at once |
| `npm run conformance` | Generates every [HTTP specs](https://github.com/microsoft/typespec/tree/main/packages/http-specs) scenario spec in both styles and compares what cannot be generated with `test/conformance/expected.json`. Build the emitter first |
| `npm run conformance:serve` | Also builds each generated project, serves it with `test/conformance/Host` and has Spector call it, comparing the scenarios that fail. Needs `dotnet`. Add `-- --update` to record a new outcome |
| `npm run check` | Runs `format:check`, `lint`, `test`, `typecheck:test` and `smoke` |

## Layout

| Path | Contents |
|---|---|
| `test/` | Tests and the helpers in `tester.ts` and `utils.ts`. Expected files live in `test/snapshots/` |
| `src/` | Emitter source. `lib.ts` defines the library, `emitter.ts` is the entry point |
| `lib/` | TypeSpec files loaded by `import "sheridan-typespec-aspnet"` |
| `test/conformance/` | The host that serves HTTP specs scenarios, and the expected outcome |
| `samples/` | Specs built and tested by `npm run compile:samples`. A matching `test/dotnet/<sample>.Tests` project tests the generated code, or `test/dotnet/CompileCheck.Tests` builds it. A test project names its packages without a version; each version is in `test/dotnet/Directory.Packages.props` ([ADR 0128](docs/decisions/0128-keep-test-package-versions-in-one-file.md)). The scaffolded stubs and `test/dotnet/StubTests.cs` are compiled into that project and run |
| `website/` | The documentation site |
| `docs/architecture.md` | [Design and generated-code conventions](docs/architecture.md) |
| `spikes/` | Throwaway experiments kept as evidence |
| `docs/decisions/` | [Architecture decision records](docs/decisions/README.md) |

## Continuous integration

Pull requests and pushes to `main` run `npm run check`, `npm run conformance`, the release notes check for the current version, and a build of the documentation site. They do not run the samples, which take too long ([ADR 0111](docs/decisions/0111-run-the-samples-locally-not-in-pull-request-ci.md)): run those [before pushing](#pull-requests). After a merge to `main` that could affect them, `.github/workflows/samples.yml` runs `npm run compile:samples` and `npm run conformance:serve`, and it can be started by hand on a branch ([ADR 0189](docs/decisions/0189-run-the-samples-after-a-merge.md)). The release workflow runs them before publishing. To cover a new kind of output, add a spec folder under `samples/`. `samples/petstore` is the Swagger Petstore, converted from OpenAPI and adapted as its header describes ([ADR 0079](docs/decisions/0079-test-against-an-adapted-swagger-petstore.md)).

Pipelines should print no warnings ([ADR 0070](docs/decisions/0070-keep-pipelines-free-of-warnings.md)). Where a sample causes one on purpose, add `#suppress` with a reason to that declaration. On a model it also covers the model's properties, so do not add properties that need their own warning there. Open an issue for any other warning you cannot fix at once ([issue 109](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/109) is closed: [ADR 0156](docs/decisions/0156-triage-the-issues-planned-for-no-version.md)). The site build and the workflows do not fail on warnings, so read their logs.

## Dependency updates

Dependabot opens a pull request each week for the npm packages, the .NET SDK, the NuGet packages of the test projects and the GitHub Actions ([ADR 0125](docs/decisions/0125-update-dependencies-with-dependabot.md)). Treat it as any other: CI on a pull request neither runs the samples nor builds any C#, so run them, and `npm run conformance:serve`, before merging one that changes the dependencies of the build.

- A NuGet update changes only `test/dotnet/Directory.Packages.props`, which holds the version of every package the test projects use ([ADR 0128](docs/decisions/0128-keep-test-package-versions-in-one-file.md)). Make the same change in `src/scaffold/projects.ts` and the [regeneration page](website/src/content/docs/regeneration.md), which Dependabot does not read, in that pull request, so that what is tested is what a new project gets. `npm run check` fails until they match.
- A .NET SDK update raises `global.json`, so contributors then need that SDK.
- Dependabot ignores the `@typespec` packages, as those of one TypeSpec release need each other's versions and a pull request that raises only some cannot install ([ADR 0183](docs/decisions/0183-test-with-typespec-1-19-and-update-its-packages-together.md)). Update them by hand in one pull request: the compiler, the libraries, the Prettier plugin, the HTTP specs and Spector. Record the new outcome with `npm run conformance:serve -- --update` and in the [conformance page](website/src/content/docs/conformance.md). Dependabot's security updates skip these packages too, so run `npm audit`. Update the tested TypeSpec release named in the [compatibility policy](website/src/content/docs/compatibility.md) and in the next point.
- The tested TypeSpec release, 1.19, is newer than the lowest the [compatibility policy](website/src/content/docs/compatibility.md) supports, 1.18. Leave `peerDependencies` as they are when updating: raising one is a breaking change.

## Tests

Tests compile a spec in memory and check the emitted files and diagnostics. Use `emit` and `getFile` for output, and `EmitterTester.diagnose` for diagnostics.

Tests stop with an error if the build is older than the source.

To accept changed snapshots, run `npm run test:update`, then review the diff. A missing snapshot is written on the first local run, and fails when `CI=true`.

## Documentation site

The site is in `website/` and has its own dependencies. CI builds and link-checks it, and a release deploys it to GitHub Pages ([ADR 0118](docs/decisions/0118-deploy-the-site-to-github-pages.md)). It needs Node.js 22.23.4 or later.

```bash
cd website
npm ci
npm run build
```

`npm run dev` serves the site locally. Diagrams in `docs/images/` are drawn by `npm run diagrams`; run `npm run sync` afterwards. In the Claude desktop app, the `docs-site` entry in `.claude/launch.json` starts it in the browser pane, after `npm ci`; the entry uses `env`, so it needs macOS or Linux. The architecture document, decision records, release notes and the README's option table are copied in at build time ([ADR 0037](docs/decisions/0037-generate-site-pages-from-repository-documents.md)); edit them where they are. After changing one while `npm run dev` runs, run `npm run sync`.

## Planning issues

An open issue planned for a version has that version's label, such as `v1.3.0`. One that is not planned for a version has the `backlog` label; when it is planned, replace the label ([ADR 0146](docs/decisions/0146-label-unplanned-issues-instead-of-a-backlog-milestone.md)).

Each open issue also has one type (`bug`, `enhancement`, `documentation` or `question`) and, unless it is a question, one priority: `priority:high`, `priority:medium` or `priority:low` ([ADR 0184](docs/decisions/0184-triage-issues-with-a-shared-skill.md)). The labels `now`, `next` and `later` say in what order to take the issues, from their perceived impact and the next release ([ADR 0185](docs/decisions/0185-order-issues-with-now-next-and-later.md)). Triage plans `now` issues for the next version and `next` issues for the minor version after it, and leaves `later` issues and questions in `backlog` ([ADR 0186](docs/decisions/0186-plan-versions-in-triage.md)). The [`triage-issues` skill](.claude/skills/triage-issues/SKILL.md) says how to choose them. It is a copy: change it in [Sheridan.Skills](https://github.com/two4suited/Sheridan.Skills/blob/main/skills/triage-issues/SKILL.md) first, then copy the file here.

## Pull requests

Every change lands through a pull request ([ADR 0013](docs/decisions/0013-review-pull-requests-with-opus.md)).

A ruleset enforces it: `main` takes no direct push, force-push or deletion ([ADR 0167](docs/decisions/0167-protect-main-with-a-ruleset.md), `.github/rulesets/main.json`).

While working on an issue, say on the issue what is going on, at the points listed in the [work-on-issue skill](.claude/skills/work-on-issue/SKILL.md#comment-on-the-issue-as-you-go) ([ADR 0190](docs/decisions/0190-comment-on-issues-while-working-on-them.md)).

1. Branch from `main`. Run `npm run check` before pushing. If the change touches `src/`, `lib/`, `samples/`, `test/dotnet/`, `scripts/compile-samples.mjs`, `global.json` or the dependencies, also run all of `npm run compile:samples` before each push, and again after merging `main` into the branch, as CI on a pull request does not ([ADR 0111](docs/decisions/0111-run-the-samples-locally-not-in-pull-request-ci.md)). While working, name only the affected samples. If it touches `src/`, `lib/`, `test/conformance/`, `scripts/conformance.mjs`, `global.json` or the dependencies, run `npm run conformance:serve` too, at the same times, and record a changed outcome in the same pull request ([ADR 0113](docs/decisions/0113-test-conformance-with-spector.md)). Say in the pull request whether they passed.
2. Update the documentation for any new or changed feature ([ADR 0048](docs/decisions/0048-update-documentation-per-issue-and-per-milestone.md)), and check all documentation again before a version is released. Open the pull request, saying what was checked and what was not. Use `Closes #N` only when the issue's "Done when" is met.
3. Start a Claude Opus review from a Claude Code session ([ADR 0024](docs/decisions/0024-run-pull-request-reviews-from-sessions.md)) with the [`reviewer` agent](.claude/agents/reviewer.md) ([ADR 0082](docs/decisions/0082-review-with-a-slim-agent.md)). Give it the pull request number, the checkout path and a short summary of the change.
4. Handle every finding ([ADR 0036](docs/decisions/0036-resolve-review-findings-before-merge.md)). Make the fixes with Claude Sonnet, not Opus: in a session running Sonnet, or with a subagent set to Sonnet ([ADR 0082](docs/decisions/0082-review-with-a-slim-agent.md)).

   | Severity | Before merging |
   |---|---|
   | Significant: reviewers call these must fix, should fix, high or medium | Fix it, or open an issue for it and say why it can wait |
   | Minor: low or nit | Fix it, or say that it is not being fixed |

   A security problem or a broken build is always fixed first.

5. Comment the review result on the pull request using this layout ([ADR 0052](docs/decisions/0052-post-review-findings-with-their-solutions.md)):

   ```markdown
   ## Claude Opus review

   **Result: ✅ ready to merge.** 3 findings: 2 fixed, 1 not changed.

   | Severity | Found | ✅ Fixed | 📝 Documented | ➖ Not changed |
   |---|---:|---:|---:|---:|
   | 🔴 High | 1 | 1 | 0 | 0 |
   | 🟠 Medium | 1 | 1 | 0 | 0 |
   | 🟡 Low | 1 | 0 | 0 | 1 |

   ### Findings

   | # | | Opus found | Solution |
   |--:|:-:|---|---|
   | 1 | 🔴 | The problem, in one short sentence | ✅ What was changed to fix it |
   | 2 | 🟠 | Another | 📝 What was documented, and the issue that tracks it |
   | 3 | 🟡 | Another | ➖ Why it was not changed |

   ### Checks

   - ✅ What was verified, and what was not
   ```

   One row per finding, most severe first, each with its solution: what was done, not only that it was done. Link the issue for anything deferred.
6. Merge once GitHub reports the pull request able to merge and no check has failed, without waiting for checks still running ([ADR 0084](docs/decisions/0084-merge-without-waiting-for-checks.md)). Then check the CI run on `main`, and the Samples run if the change started one ([ADR 0189](docs/decisions/0189-run-the-samples-after-a-merge.md)): fix a failure before merging or releasing anything else.
7. Delete the branch. GitHub removes the remote one on merge ([ADR 0018](docs/decisions/0018-delete-branches-after-merge.md)).

## Releases

See [the release process](docs/releases/README.md). A stable version tag publishes the package to npm, so do not run `npm publish` yourself.

