---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Read JSON numbers strictly

## Context and Problem Statement

ASP.NET Core's web defaults accept numbers written as strings. This describes integers as `integer` or `string` in OpenAPI and makes an `int`/`string` union fail on string input. Which number handling does generated code use?

## Considered Options

* Strict number handling
* Web defaults

## Decision Outcome

Chosen option: "Strict number handling", because generated servers should match their spec.

### Consequences

* Bad, because it changes behaviour compared with a default ASP.NET Core app.

### Confirmation

The compiling sample is in [spikes/csharp-unions](../../spikes/csharp-unions/README.md). Implemented by [issue 15](https://github.com/two4suited/openapi.gen.serverside/issues/15).

## Pros and Cons of the Options

### Strict number handling

* Good, because the schema and wire format match a typed spec.
* Bad, because clients sending numbers as strings are rejected.

### Web defaults

* Good, because it is lenient and familiar.
* Bad, because schemas are looser and some unions cannot be read.

## More Information

The agent proposed this from the spike results. The owner accepted it on 2026-11-27.
