---
status: accepted
date: 2026-12-06
decision-makers: Brian Sheridan
---

# Bind label and matrix path parameters

## Context and Problem Statement

Path expansions written `{.x}` (label) and `{;x}` (matrix) were refused as `unsupported-route` ([issue 238](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/238)). Can ASP.NET Core route and bind them?

## Considered Options

* Keep refusing them
* Route them as text in the segment, and split lists the handler reads
* Read the whole path in a catch-all and parse it

## Decision Outcome

Chosen option: "Route them as text in the segment, and split lists the handler reads", because a route template can hold literal text before a parameter, and binding already reads a list from one value.

* `{.x}` becomes `.{x}` and `{;x}` becomes `;x={x}` in the segment, so the route is told apart by its text as ASP.NET Core does.
* A label list is split at commas, or at `.` when exploded. A matrix list is repeated `;x=a;x=b`, with or without explode, so the value after the first `;x=` is split at `;x=`.
* An optional label or matrix parameter is refused, as ASP.NET Core cannot leave out text that follows a name.
* `{#x}` is still refused.

### Consequences

* Good, because single values and lists bind in both styles, and each bad value is a 400.
* Bad, because record and model values, which the `routes` spec also holds, still cannot be bound ([issue 287](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/287)), so that spec still does not generate.
* Bad, because a list item holding the separator, such as a `.` in an exploded label, is read as two items.

## Pros and Cons of the Options

### Keep refusing them

* Good, because nothing is read wrongly.
* Bad, because such specs cannot be generated.

### Read the whole path in a catch-all and parse it

* Good, because it could hold any shape.
* Bad, because ASP.NET Core does not allow a catch-all in a segment with other text, and it would hide the route from routing and the OpenAPI document.

## More Information

Proposed by the agent. The owner asked to work on the 1.4 issues on 2026-12-06.
