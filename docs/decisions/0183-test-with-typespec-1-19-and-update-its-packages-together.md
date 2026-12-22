---
status: accepted
date: 2026-12-22
decision-makers: Brian Sheridan
---

# Test with TypeSpec 1.19 and update its packages together by hand

## Context and Problem Statement

Dependabot's pull request for the TypeSpec group ([pull request 341](https://github.com/two4suited/Sheridan.Typespec.Aspnet/pull/341)) cannot install ([issue 347](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/347)). It raises seven packages to the 1.19 release, six of which need `@typespec/compiler` `^1.19.0` (all but `@typespec/prettier-plugin-typespec`), while the compiler is pinned at 1.18.1 ([ADR 0182](0182-pin-the-compiler-at-the-patched-1-18-release.md)). `.github/dependabot.yml` ignores the compiler, `@typespec/http`, `@typespec/versioning` and the conformance packages. The packages of a TypeSpec release need each other's versions as peers, so a pull request that raises only some of them can never install. Which versions are tested, and who raises them?

## Considered Options

* Raise the whole set to 1.19, and have Dependabot ignore every `@typespec` package
* Raise the whole set to 1.19, and have Dependabot propose every `@typespec` package
* Stay on 1.18, and have Dependabot ignore every `@typespec` package

## Decision Outcome

Chosen option: "Raise the whole set to 1.19, and have Dependabot ignore every `@typespec` package", because the owner asked for the compiler to be updated, and a partial update cannot install.

* `package.json` pins `@typespec/compiler` and `@typespec/http` at 1.19.0, and the other TypeSpec packages at the versions released with them. The HTTP specs move to `0.1.0-alpha.47` and Spector to `0.1.0-alpha.32`, as the earlier ones accept only the 1.18 release.
* Peer dependencies and the [compatibility policy](../../website/src/content/docs/compatibility.md) do not change: 1.18 or later 1.x is still accepted. Nothing is breaking.
* Dependabot ignores `@typespec/*`. A new TypeSpec release is taken by hand, in one pull request, as [CONTRIBUTING](../../CONTRIBUTING.md#dependency-updates) describes.

This supersedes ADR 0182, and the part of [ADR 0125](0125-update-dependencies-with-dependabot.md) that has Dependabot propose the TypeSpec packages and that tests the oldest supported versions of them.

### Consequences

* Good, because Dependabot no longer opens a TypeSpec pull request that cannot install.
* Good, because `npm audit` still reports nothing: 1.19.0 depends on `tar` `^8.0.3`, as 1.18.1 does.
* Bad, because the lowest supported release, 1.18, is no longer what is tested. A change that needs 1.19 would not be noticed by CI.
* Bad, because nobody is told of a new TypeSpec release.
* Bad, because the ignore rule also stops Dependabot's security update pull requests for these packages, so run `npm audit` when updating them by hand.

### Confirmation

The unchanged emitter was run with both sets. `npm run check` passes with each, and all 27 samples generate the same files. `npm run compile:samples` and `npm run conformance:serve` pass with 1.19.

## Pros and Cons of the Options

### Have Dependabot propose every package

* Good, because new releases are noticed.
* Bad, because the HTTP specs and Spector would be raised without their recorded outcome, which `npm run conformance:serve` writes and CI does not run.

### Stay on 1.18

* Good, because the lowest supported release stays tested.
* Bad, because the tested set falls behind what a new project installs, which is already 1.19.

## More Information

Proposed by the agent for [issue 347](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/347). The owner chose to update the compiler; the agent proposed the Dependabot rule.
