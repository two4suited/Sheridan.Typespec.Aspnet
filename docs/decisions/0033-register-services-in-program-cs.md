---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Register service implementations in Program.cs

## Context and Problem Statement

`Program.cs` is created once and never edited by the emitter. How is the implementation of a newly added service interface registered?

## Considered Options

* The developer adds a line
* Discover implementations by reflection
* Each stub registers itself

## Decision Outcome

Chosen option: "The developer adds a line", because the owner chose it.

### Consequences

* Good, because dependency injection stays explicit.
* Neutral, because startup fails and prints the line to add.

### Confirmation

Implemented by [issue 22](https://github.com/two4suited/openapi.gen.serverside/issues/22).

## Pros and Cons of the Options

### The developer adds a line

* Good, because registration is visible and ordinary.
* Bad, because a new interface needs an edit to `Program.cs`.

### Discover implementations by reflection

* Good, because no edit is needed.
* Bad, because behaviour is hidden and harder to support with Native AOT.

### Each stub registers itself

* Good, because no edit to `Program.cs` is needed.
* Bad, because it is an unusual pattern.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
