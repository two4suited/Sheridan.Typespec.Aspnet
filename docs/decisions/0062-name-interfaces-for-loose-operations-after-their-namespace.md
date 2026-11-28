---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Name interfaces for loose operations after their namespace

## Context and Problem Statement

TypeSpec operations can be declared in a namespace, outside any interface. Which service interface holds them?

## Considered Options

* One named after the namespace
* One shared `IOperationsService`

## Decision Outcome

Chosen option: "One named after the namespace", because it groups operations as the spec does.

### Consequences

* Neutral, because at the service root the name is that of the service namespace, and a clash is numbered and reported.

### Confirmation

`test/services.test.ts` covers it. Added by [issue 16](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/16).

## Pros and Cons of the Options

### One named after the namespace

* Good, because related operations stay together.
* Bad, because it can clash with an interface of the same name.

### One shared `IOperationsService`

* Good, because it is predictable.
* Bad, because unrelated operations share an interface.

## More Information

The owner chose this on 2026-11-28.
