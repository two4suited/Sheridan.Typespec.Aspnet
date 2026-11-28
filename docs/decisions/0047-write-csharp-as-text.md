---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Write C# as text

## Context and Problem Statement

[0005](0005-build-a-new-emitter.md) chose to build on the TypeSpec emitter framework and Alloy C#. Alloy C# cannot declare `sealed record` or unions, and it re-cases and qualifies names that the naming engine already decides. How is C# written?

## Considered Options

* Our own small writer, with fully qualified references
* Alloy core with our own declaration components
* Alloy C# fully, working around gaps

## Decision Outcome

Chosen option: "Our own small writer, with fully qualified references", because the owner chose it.

### Consequences

* Neutral, because this replaces the Alloy part of 0005; building a new emitter still stands.
* Neutral, because it supersedes [0016](0016-pin-alloy-to-the-emitter-framework-version.md) and [0022](0022-declare-unions-with-an-own-alloy-component.md).

### Confirmation

Generated C# is compiled with warnings as errors in CI. Added by [issue 11](https://github.com/two4suited/openapi.gen.serverside/issues/11).

## Pros and Cons of the Options

### Our own small writer, with fully qualified references

* Good, because output is predictable and easy to test.
* Good, because the Alloy dependencies and their version constraints go away.
* Bad, because references and usings are managed by hand.

### Alloy core with our own declaration components

* Good, because it stays with the earlier choice.
* Bad, because it is more work and complexity.

### Alloy C# fully, working around gaps

* Good, because it uses upstream components.
* Bad, because it is the most effort and risk.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
