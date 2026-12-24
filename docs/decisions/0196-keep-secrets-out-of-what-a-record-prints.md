---
status: accepted
date: 2026-12-24
decision-makers: Claude
---

# Keep secrets out of what a record prints

## Context and Problem Statement

Models are records, whose `ToString()` prints every property, so logging a request wrote its `@secret` values ([issue 412](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/412)).

## Considered Options

* Generate `PrintMembers` for a record that declares a secret
* Generate `ToString()`
* Hold a secret in a type of its own that prints nothing

## Decision Outcome

Chosen option: "Generate `PrintMembers`", because records that derive from one another then keep building one line, and a property keeps its own type.

* A value that is there prints as `***`, and one that is not prints as nothing.
* A secret text has `DataType(DataType.Password)`, which the served document writes as `format: password`, as `@typespec/openapi3` does.
* A property is secret when it, or what it holds in a list, dictionary or union, is `@secret`. Parameters that are not in a model, and values inside a union's C# type, are not covered.

### Consequences

* Good, because logging a model no longer logs its secrets.
* Bad, because the generated code is a little larger for a model with a secret.
