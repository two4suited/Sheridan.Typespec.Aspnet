---
status: accepted, partly superseded by [0191](0191-skip-ci-for-the-owners-pull-requests.md)
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Test conformance with Spector, and serve the scenarios outside pull request CI

## Context and Problem Statement

The `@typespec/http-specs` scenarios are to run against generated servers in both styles, with CI reporting coverage and listing what is unsupported ([issue 49](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/49)). Spector's `knock` command calls a server and checks its answers, but a server needs services that answer as each scenario expects, and building it needs .NET, which pull request CI no longer does ([0111](0111-run-the-samples-locally-not-in-pull-request-ci.md)). How are the scenarios served, and where?

## Considered Options

* Stand-in services made at run time, served locally and at release, with generation only in CI
* Stand-in services made at run time, served in pull request CI
* Hand-written services for each scenario
* Report generation only

## Decision Outcome

Chosen option: "Stand-in services made at run time, served locally and at release, with generation only in CI", because it covers every generated spec with one host, and keeps pull request CI without .NET as 0111 chose.

* `test/conformance/Host` implements every generated service with a `DispatchProxy`, which reads the response the scenario expects into the generated result and body types.
* `scripts/conformance.mjs` runs each spec in both styles and compares the outcome with `test/conformance/expected.json`. A difference either way fails the run, so a fixed scenario is recorded too.
* CI runs `npm run conformance` and writes the report to the job summary. The release workflow runs `npm run conformance:serve`, as does a contributor who changes what it tests.

### Consequences

* Good, because a new scenario spec needs no code of its own.
* Good, because a regression in what generates is found on every pull request.
* Bad, because a regression in what a served scenario does is found only if the local run is made, or at release.
* Bad, because a response is read before it is written, so a value the host cannot read counts as a failure even if the server could write it.
* Bad, because what a service receives is not checked.

### Confirmation

The runs compare with the expected outcome. The [conformance page](../../website/src/content/docs/conformance.md) is updated by hand when that changes.

## Pros and Cons of the Options

### Stand-in services made at run time, served in pull request CI

* Good, because every change is checked.
* Bad, because it brings .NET and a long step back to pull request CI.

### Hand-written services for each scenario

* Good, because requests could be checked too.
* Bad, because there are hundreds of scenarios to write and keep.

### Report generation only

* Good, because it needs only Node.
* Bad, because it says nothing of how a server behaves.

## More Information

Proposed by the agent. The owner approved adding the Spector packages as development dependencies. The owner accepted it on 2026-11-29.
