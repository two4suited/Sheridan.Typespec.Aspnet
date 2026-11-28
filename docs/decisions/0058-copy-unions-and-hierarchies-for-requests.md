---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Copy unions and hierarchies for requests

## Context and Problem Statement

A request leaves out properties by visibility. When they are inside a union or a `@discriminator` hierarchy, what is generated?

## Considered Options

* Generate a request copy of the whole union or hierarchy
* Report an error

## Decision Outcome

Chosen option: "Generate a request copy of the whole union or hierarchy", because it protects against over-posting without refusing the spec.

### Consequences

* Bad, because a copy whose cases can no longer be told apart is still refused.
* Bad, because merge patches of `@discriminator` models, derived models and undiscriminated unions of models are not covered.

### Confirmation

`test/dotnet/unions.Tests` covers it. Added by [issue 88](https://github.com/two4suited/openapi.gen.serverside/issues/88).

## Pros and Cons of the Options

### Generate a request copy of the whole union or hierarchy

* Good, because clients cannot set hidden properties and nothing is refused.
* Bad, because it adds types and names.

### Report an error

* Good, because it is simple and safe.
* Bad, because such specs cannot be generated.

## More Information

The owner chose this on 2026-11-28.
