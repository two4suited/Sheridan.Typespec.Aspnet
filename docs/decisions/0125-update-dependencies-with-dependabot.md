---
status: accepted, partly superseded by [0183](0183-test-with-typespec-1-19-and-update-its-packages-together.md)
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Update dependencies with Dependabot

## Context and Problem Statement

The build depends on npm and NuGet packages, the .NET SDK and GitHub Actions, which are updated by hand. Which tool proposes updates?

## Considered Options

* Dependabot
* Renovate
* Keep updating by hand

## Decision Outcome

Chosen option: "Dependabot", because the repository is on GitHub, it needs no app or token, and it covers all four.

* Weekly. Minor and patch updates of each kind come in one pull request, and the TypeSpec packages together.
* A version is proposed once it is seven days old.
* Not proposed: the oldest supported versions of the TypeSpec compiler and libraries, which are then what is tested, the conformance packages, whose recorded outcome changes with them, and a new major of the Node.js types.
* Nothing merges by itself.

### Consequences

* Good, because old and vulnerable versions are noticed.
* Bad, because CI does not run the samples ([ADR 0111](0111-run-the-samples-locally-not-in-pull-request-ci.md)), so someone must before merging.
* Bad, because the versions written into scaffolded projects are still updated by hand.

## Pros and Cons of the Options

### Renovate

* Good, because its rules could update the versions in `src/scaffold/`.
* Bad, because it needs an app installed and more configuration.

### Keep updating by hand

* Good, because no pull requests arrive.
* Bad, because updates are forgotten, and the issue asks for a bot.

## More Information

Proposed by the agent for [issue 53](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/53).
