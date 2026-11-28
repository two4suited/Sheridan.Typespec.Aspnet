---
status: proposed
date: 2026-11-27
decision-makers: Claude (agent)
---

# Nest `Results<>` when an operation has more than six responses

## Context and Problem Statement

ASP.NET Core's `Results<>` accepts at most six types. How are larger operations mapped?

## Considered Options

* Nest one `Results<>` inside another
* Return `IResult` and add `Produces` metadata

## Decision Outcome

Proposed option: "Nest one `Results<>` inside another", because it keeps compile-time checking.

### Consequences

* Good, because larger operations stay type checked.

### Confirmation

The compiling sample is in [spikes/csharp-unions](../../spikes/csharp-unions/README.md). Implemented by [issue 25](https://github.com/two4suited/openapi.gen.serverside/issues/25).

## Pros and Cons of the Options

### Nest one `Results<>` inside another

* Good, because return types stay checked and OpenAPI metadata is kept.
* Bad, because the mapping code needs an explicit variable of the inner type.

### Return `IResult` and add `Produces` metadata

* Good, because the code is flat.
* Bad, because the compiler no longer checks the responses, and metadata is written separately.

## More Information

Proposed by the agent from the spike results.
