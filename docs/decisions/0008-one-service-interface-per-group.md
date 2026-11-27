---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Generate one service interface per TypeSpec interface

## Context and Problem Statement

Developers write their code in a service layer. What shape should it take?

## Decision Drivers

* A clear place for developer code
* The same contract for both styles

## Considered Options

* One interface per TypeSpec interface
* One handler per operation
* Both, chosen by option

## Decision Outcome

Chosen option: "One interface per TypeSpec interface", because the owner chose it.

### Consequences

* Good, because `interface Widgets` maps to `IWidgetsService`.
* Neutral, because the developer's implementation fails to compile until a new operation is added to it.
* Neutral, because the rule for operations outside an interface is open ([issue 16](https://github.com/two4suited/openapi.gen.serverside/issues/16)).
* Neutral, because the handler style is in the backlog ([issue 57](https://github.com/two4suited/openapi.gen.serverside/issues/57)).

### Confirmation

Interface generation is covered by [issue 16](https://github.com/two4suited/openapi.gen.serverside/issues/16).

## Pros and Cons of the Options

### One interface per TypeSpec interface

* Good, because it follows the structure of the spec.
* Bad, because a large interface makes a large service class.

### One handler per operation

* Good, because classes stay small.
* Bad, because there are many more files.

### Both, chosen by option

* Good, because users can pick.
* Bad, because it needs more generator and test work.

## More Information

How versioning affects this shape is still open ([issue 64](https://github.com/two4suited/openapi.gen.serverside/issues/64)).

The owner chose from the options offered. The agent drafted the context, drivers, pros and cons.
