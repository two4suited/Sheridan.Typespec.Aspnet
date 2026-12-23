---
status: accepted, partly superseded by [0191](0191-skip-ci-for-the-owners-pull-requests.md)
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Run the samples locally, not in CI

## Context and Problem Statement

`npm run compile:samples` takes about five and a half of the six and a half minutes of a CI run, on every pull request and every push to `main`. The owner found this far too long. Where should the samples run?

## Considered Options

* Run them locally before each push, and in CI only for a release
* Run them only locally
* Keep them on pull requests, and make them faster

## Decision Outcome

Chosen option: "Run them locally before each push, and in CI only for a release", because a local run takes far less time than CI's and, since pull requests merge without waiting for CI ([0084](0084-merge-without-waiting-for-checks.md)), is already the check sure to finish first. Releases are rare and a published npm version cannot be replaced, so the release workflow still runs every sample.

This supersedes [0086](0086-run-samples-side-by-side.md), but carries forward the rest of its decision: samples run side by side and can be named, each run copies the .NET test projects to a folder of its own, and by default a third as many samples run at once as there are processors, and at least two. It also replaces what earlier records say about CI compiling the samples, including [0006](0006-target-dotnet-11-only.md)'s statement that CI compiles generated output with the .NET 11 SDK: only the release workflow does.

All of them are run before a push that changes what they could be affected by: `src/`, `lib/`, `samples/`, `test/dotnet/`, `scripts/compile-samples.mjs`, `global.json` or the dependencies. They are run again after merging `main` into such a branch. The pull request says whether they passed.

### Consequences

* Good, because CI on pull requests and `main` no longer waits for the samples or installs the .NET SDK.
* Bad, because nothing automatic builds or tests the generated C# until a release: a skipped local run lets a fault reach `main`.
* Bad, because the samples are checked only on the contributor's operating system and SDK between releases. A fault that appears only on Linux is found at release.
* Neutral, because `npm run check` and the documentation site still run in CI.

### Confirmation

The pull request says that all samples passed, and the reviewer checks that it does. The [release workflow](../../.github/workflows/release.yml) runs them before publishing.

## Pros and Cons of the Options

### Locally, and in CI only for a release

* Good, because pull requests finish sooner and releases stay checked.
* Bad, because a fault may be found late.

### Only locally

* Good, because releases finish sooner too.
* Bad, because a package could be published that no automated run built.

### Keep them on pull requests, and make them faster

* Good, because every change stays checked automatically.
* Bad, because [0086](0086-run-samples-side-by-side.md) already ran them side by side, and they remain most of the run.

## More Information

The owner chose this on 2026-11-29.
