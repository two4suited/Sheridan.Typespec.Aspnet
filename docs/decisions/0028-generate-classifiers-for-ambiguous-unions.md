---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Generate classifiers for unions JSON cannot tell apart

## Context and Problem Statement

System.Text.Json cannot deserialize a union whose cases share a JSON kind, such as several objects. How does generated code read them?

## Considered Options

* `JsonPolymorphic` when there is a discriminator, otherwise a generated classifier
* Require a discriminator and report a diagnostic otherwise

## Decision Outcome

Chosen option: "`JsonPolymorphic` when there is a discriminator, otherwise a generated classifier", because it supports more specs.

### Consequences

* Neutral, because shapes that cannot be told apart still need a diagnostic.

### Confirmation

The compiling sample is in [spikes/csharp-unions](../../spikes/csharp-unions/README.md). Implemented by [issue 12](https://github.com/two4suited/openapi.gen.serverside/issues/12).

## Pros and Cons of the Options

### `JsonPolymorphic` when there is a discriminator, otherwise a generated classifier

* Good, because declared discriminators are used and other shapes still work.
* Bad, because classifiers need rules for overlapping shapes.

### Require a discriminator and report a diagnostic otherwise

* Good, because reading is unambiguous.
* Bad, because some valid specs could not be generated.

## More Information

The agent proposed this from the spike results. The owner accepted it on 2026-11-27.
