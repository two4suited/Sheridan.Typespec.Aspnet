---
status: superseded by [0183](0183-test-with-typespec-1-19-and-update-its-packages-together.md)
date: 2026-12-22
decision-makers: Brian Sheridan
---

# Pin the compiler at the patched 1.18 release

## Context and Problem Statement

A development `npm audit` reports two high findings: `tar` 7.5.24, and `@typespec/compiler` 1.18.0 because it depends on that `tar` ([issue 348](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/348)). The patched `tar` releases are 8.0.0 and later; one advisory needs 8.0.2. No 7.x release is patched. Compiler 1.18.0 imports `tar/extract`, which `tar` 8 no longer exports, so `tsp` fails to load when that override is forced. TypeSpec released `@typespec/compiler` 1.18.1, which depends on `tar` `^8.0.3`. Dependabot ignores `@typespec/compiler` so the lowest supported 1.18 line stays tested ([ADR 0125](0125-update-dependencies-with-dependabot.md)). Raising the compiler to 1.19.0 would leave that line. How are the findings cleared?

## Considered Options

* Pin `@typespec/compiler` at 1.18.1
* Override `tar` to 8 while keeping compiler 1.18.0
* Raise `@typespec/compiler` to 1.19.0
* Leave 1.18.0 and record why the pin cannot move

## Decision Outcome

Chosen option: "Pin `@typespec/compiler` at 1.18.1", because that patch is the TypeSpec release that depends on patched `tar`, a development install then reports none of those high findings, and the supported line stays 1.18.

* `package.json` pins the compiler at `1.18.1`. `@typespec/http` stays at `1.18.0`.
* Peer dependencies and the [compatibility policy](../../website/src/content/docs/compatibility.md) still accept 1.18 or later 1.x. Dropping 1.18 would be a breaking change.
* Dependabot still ignores `@typespec/compiler`, so 1.19.0 is not proposed.

### Consequences

* Good, because `npm audit` of a development install no longer reports the high `tar` findings.
* Good, because `tsp` still loads: 1.18.1 uses the `tar` 8 API.
* Bad, because compiler 1.18.0 is no longer the version in the lockfile. It remains supported. A project that still installs 1.18.0 still receives the `tar` 7 advisories from that compiler.
* Bad, because the compiler pin is a patch above the first 1.18 release until a later change raises the supported line.

### Confirmation

`npm audit` after `npm ci` reports no high findings. `npx tsp --version` prints `1.18.1`.

## Pros and Cons of the Options

### Override tar to 8

* Good, because the compiler pin would stay 1.18.0.
* Bad, because compiler 1.18.0 imports `tar/extract`, and `tsp --version` then fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`.

### Raise the compiler to 1.19.0

* Good, because `npm audit` names 1.19.0 as the available fix.
* Bad, because 1.19.0 is a later TypeSpec minor, which Dependabot is configured to ignore, and 1.18.1 already depends on patched `tar`.

### Leave 1.18.0 and record the advisory

* Good, because the tested compiler stays the first 1.18 release.
* Bad, because the high findings remain on every development install.

## More Information

Proposed by the agent for [issue 348](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/348). TypeSpec's compiler changelog for 1.18.1 records the `tar` 8 update.
