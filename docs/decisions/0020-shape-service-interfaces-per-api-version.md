---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Generate service interfaces and models per API version

## Context and Problem Statement

When a spec declares several API versions, how are service interfaces shaped?

## Considered Options

* Per version, such as `V1.IWidgetsService` and `V2.IWidgetsService`
* One interface covering every version

## Decision Outcome

Chosen option: "Per version, such as `V1.IWidgetsService` and `V2.IWidgetsService`", because the owner chose it.

### Consequences

* Good, because a change in one version cannot silently change another.
* Bad, because generated and developer code grow with each version.

### Confirmation

The compiling sample is in [spikes/csharp-unions](../../spikes/csharp-unions/README.md). Implemented by [issue 44](https://github.com/two4suited/openapi.gen.serverside/issues/44).

## Pros and Cons of the Options

### Per version, such as `V1.IWidgetsService` and `V2.IWidgetsService`

* Good, because each contract is exact and type checked.
* Bad, because the developer implements each version and shares logic by hand.

### One interface covering every version

* Good, because there is less code to write.
* Bad, because models must cover all versions and the compiler checks less.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
