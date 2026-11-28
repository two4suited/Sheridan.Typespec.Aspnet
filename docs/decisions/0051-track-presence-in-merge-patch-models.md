---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Track presence in merge-patch models with wrapper types

## Context and Problem Statement

A merge patch distinguishes a property that is absent, set, or cleared with null. A nullable property cannot. How do generated models show this?

## Considered Options

* Wrapper structs, `Optional<T>` and `OptionalNullable<T>`
* Pass the raw JSON to the service
* A set of the property names that were sent

## Decision Outcome

Chosen option: "Wrapper structs, `Optional<T>` and `OptionalNullable<T>`", because presence stays typed.

### Consequences

* Good, because a property that cannot be cleared refuses null.

### Confirmation

`test/dotnet/models.Tests` checks absent, set and cleared. Added by [issue 13](https://github.com/two4suited/openapi.gen.serverside/issues/13).

## Pros and Cons of the Options

### Wrapper structs, `Optional<T>` and `OptionalNullable<T>`

* Good, because presence is typed and checked on each property.
* Bad, because values are reached through `.Value`.

### Pass the raw JSON to the service

* Good, because nothing is generated.
* Bad, because the service loses all typing.

### A set of the property names that were sent

* Good, because properties keep their plain types.
* Bad, because it is easy to forget to check.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
