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
* A property is secret when it, or what it holds in a list, dictionary or union, is `@secret`, or when a property that overrides it is.
* Models, the record of a multipart body's parts, and the records of results, for their headers, print this way. Not covered: parameters that are not in a model, which no record holds, a response body that is itself a secret, and values inside a union's C# type.

### Consequences

* Good, because logging a generated record no longer logs the secrets named above.
* Bad, because the generated code is a little larger for a model with a secret.
