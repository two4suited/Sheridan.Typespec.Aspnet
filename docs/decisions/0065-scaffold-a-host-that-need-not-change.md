---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Scaffold a host that need not change

## Context and Problem Statement

The files of the host project are created before the generated setup has all its features, and are never changed afterwards. What does the first `Program.cs` call?

## Considered Options

* The three extensions from the start, empty where nothing exists yet
* Only what works today

## Decision Outcome

Chosen option: "The three extensions from the start, empty where nothing exists yet", because files of the developer are never changed afterwards.

### Consequences

* Neutral, because `<Name>` in the method names is the project name in PascalCase.
* Neutral, because every sample's scaffolded solution is built in CI.

### Confirmation

`scripts/compile-samples.mjs` builds them, and `test/scaffold.test.ts` covers what is written. Added by [issue 19](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/19).

## Pros and Cons of the Options

### The three extensions from the start, empty where nothing exists yet

* Good, because later features arrive without editing the host.
* Bad, because two of them do nothing at first.

### Only what works today

* Good, because there are no empty methods.
* Bad, because hosts created now would miss later features.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
