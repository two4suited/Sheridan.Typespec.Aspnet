---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Map TypeSpec scalars to .NET types

## Context and Problem Statement

Some scalars have no exact .NET equivalent, and `@encode` changes how values are written. How are they generated?

## Considered Options

* Standard .NET types, with generated converters for encodings
* Unlimited types such as `BigInteger`
* Keep unusual values as strings

## Decision Outcome

Chosen option: "Standard .NET types, with generated converters for encodings", because service code stays typed and familiar.

### Consequences

* Good, because encodings are explicit on each property.
* Neutral, because combinations without a converter are reported rather than guessed.

### Confirmation

`test/scalars.test.ts` checks the mapping and `test/dotnet/scalars.Tests` round trips every type and encoding. Added by [issue 10](https://github.com/two4suited/openapi.gen.serverside/issues/10).

## Pros and Cons of the Options

### Standard .NET types, with generated converters for encodings

* Good, because service code uses familiar types.
* Bad, because `integer` and `numeric` are limited to `long` and `decimal`, and `TimeSpan` has no months or years.

### Unlimited types such as `BigInteger`

* Good, because large values fit.
* Bad, because they are awkward to use and JSON support needs more converters.

### Keep unusual values as strings

* Good, because nothing is lost.
* Bad, because the generated code is loosely typed.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
