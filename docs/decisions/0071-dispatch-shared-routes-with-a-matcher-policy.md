---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Dispatch shared routes by content type and fixed values

## Context and Problem Statement

TypeSpec lets operations share a verb and route with `@sharedRoute`. ASP.NET Core cannot choose between two endpoints with the same verb and route. What does the generated server do?

## Considered Options

* Dispatch where a request identifies the operation
* Dispatch by content type only
* Report shared routes as unsupported

## Decision Outcome

Chosen option: "Dispatch where a request identifies the operation", because it serves the shared routes that can be served and reports the others at compile time.

Every pair of operations sharing a verb and route must differ in one of:

* the value of a required query parameter or header whose type is one literal or enum member, or of a query value written into the route;
* the content types of a required body, with none in common and no wildcard.

Otherwise the compile reports `ambiguous-route`.

### Consequences

* Good, because each operation keeps its own endpoint, handler and metadata.
* Neutral, because the generated project holds a matcher policy, registered by `Add<Name>Api()`, when the spec needs one.
* Bad, because a request matching no operation gets 404, even when only a value is wrong. A content type that none accepts gets 415; a request without one, or with an undeclared `+json` type, gets 404.

### Confirmation

`test/dotnet/routes.Tests` calls the operations over HTTP, and `test/routes.test.ts` covers the diagnostics. Added by [issue 23](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/23).

## Pros and Cons of the Options

### Dispatch where a request identifies the operation

* Good, because it covers the usual ways of sharing a route.
* Bad, because it is code of our own in ASP.NET Core's routing.

### Dispatch by content type only

* Good, because ASP.NET Core does it itself.
* Bad, because routes told apart by a value are refused.

### Report shared routes as unsupported

* Good, because there is nothing to maintain.
* Bad, because such specs cannot be generated.

## More Information

The owner chose this on 2026-11-28.
