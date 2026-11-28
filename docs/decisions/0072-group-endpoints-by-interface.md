---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Map each interface as a route group with its own class

## Context and Problem Statement

How are Minimal API routes laid out in the generated code, and which tags do they carry?

## Considered Options

* One class and route group for each interface
* One class mapping every route
* One class for each operation

## Decision Outcome

Chosen option: "One class and route group for each interface", because it matches the service interfaces ([ADR 0008](0008-one-service-interface-per-group.md)).

* `<Group>Endpoints.Map<Group>Endpoints(this RouteGroupBuilder)` creates a group under the leading segments all its routes share, and maps named static handlers.
* `Map<Name>Api()` calls each from one group at the root.
* A group is tagged with the `@tag`s of its interface and namespaces, or with the group's name when there are none. An operation's own tags are added.

### Consequences

* Good, because conventions can be added to a whole group.
* Neutral, because without the default tag, ASP.NET Core would tag endpoints with the assembly name.

### Confirmation

`test/routes.test.ts` and `test/dotnet/routes.Tests`. Added by [issue 23](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/23).

## Pros and Cons of the Options

### One class and route group for each interface

* Good, because files stay small and follow the spec.

### One class mapping every route

* Bad, because it grows with the whole API.

### One class for each operation

* Bad, because it adds many files with little in each.

## More Information

[Issue 23](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/23) set the layout. The agent chose the tags. The owner accepted them on 2026-11-28.
