---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Render both styles from one intermediate model

## Context and Problem Statement

Minimal API and controller output must behave the same and share a service layer. How is the emitter structured?

## Considered Options

* Collect into a style-neutral model, then render
* Render directly from the TypeSpec program

## Decision Outcome

Chosen option: "Collect into a style-neutral model, then render", because it keeps the two styles consistent.

### Consequences

* Good, because switching style cannot change contracts.

### Confirmation

[The architecture document](../architecture.md) sets the rules. [issue 8](https://github.com/two4suited/openapi.gen.serverside/issues/8) builds the model.

## Pros and Cons of the Options

### Collect into a style-neutral model, then render

* Good, because both styles share collection, naming and types.
* Good, because the model can be tested without C#.
* Bad, because the model is an extra layer to maintain.

### Render directly from the TypeSpec program

* Good, because there is less code at first.
* Bad, because each style would repeat the traversal and could drift apart.

## More Information

The agent proposed this, following the architecture issue. The owner accepted it on 2026-11-27.
