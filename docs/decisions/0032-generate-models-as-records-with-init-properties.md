---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Generate models as records with init properties

## Context and Problem Statement

Models need validation attributes that work in both styles. A positional record with `property:` targeted attributes makes controller requests fail with status 500; without that target, OpenAPI omits the constraints. What shape do generated models take?

## Considered Options

* Records with `required` init properties
* Classes with settable properties

## Decision Outcome

Chosen option: "Records with `required` init properties", because the owner chose it.

### Consequences

* Good, because one model shape serves both styles.
* Neutral, because a missing required member fails while reading JSON, so its error body needs shaping.

### Confirmation

Validation was checked on 2026-11-27 with a scratch project on .NET SDK 11.0.100, in both styles. [issue 11](https://github.com/two4suited/openapi.gen.serverside/issues/11) and [issue 14](https://github.com/two4suited/openapi.gen.serverside/issues/14) implement it.

## Pros and Cons of the Options

### Records with `required` init properties

* Good, because Minimal API and controller validation both accept them.
* Good, because they keep value equality and immutability.
* Bad, because construction is longer than with positional records.

### Classes with settable properties

* Good, because they are familiar.
* Bad, because value equality and immutability are lost.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
