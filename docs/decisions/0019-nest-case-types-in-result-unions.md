---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Nest case types inside their result union

## Context and Problem Statement

Each operation's result union has one case type per response. Where do those types live?

## Considered Options

* Nested, such as `ReadWidgetResult.NotFound`
* Flat, such as `ReadWidgetNotFound`

## Decision Outcome

Chosen option: "Nested, such as `ReadWidgetResult.NotFound`", because the owner chose it.

### Consequences

* Good, because case names stay short and match the response, such as `Ok`.
* Bad, because a case cannot be named `Value` or after its union, so the naming engine must avoid those.
* Neutral, because this replaces the flat names sketched in the plan.

### Confirmation

The compiling sample is in [spikes/csharp-unions](../../spikes/csharp-unions/README.md). [issue 17](https://github.com/two4suited/openapi.gen.serverside/issues/17) generates this shape.

## Pros and Cons of the Options

### Nested, such as `ReadWidgetResult.NotFound`

* Good, because cases stay grouped and the namespace stays uncluttered.
* Bad, because names are longer where they are used.

### Flat, such as `ReadWidgetNotFound`

* Good, because it matches the sketch in the plan.
* Bad, because every operation adds several types to the namespace.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
