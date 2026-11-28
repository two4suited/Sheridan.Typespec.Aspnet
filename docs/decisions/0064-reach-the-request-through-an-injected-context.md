---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Reach the request through an injected context

## Context and Problem Statement

How does service code reach the current user, request headers and other request data without depending on ASP.NET Core's `HttpContext`?

## Considered Options

* A generated `IRequestContext` injected into the service
* A context parameter on every method
* Nothing generated

## Decision Outcome

Chosen option: "A generated `IRequestContext` injected into the service", because it keeps signatures clean and services free of HTTP types.

### Consequences

* Neutral, because the owner chose all of: the user, request headers, request details and adding response headers.
* Neutral, because a response header the spec declares is set from the result.

### Confirmation

`test/dotnet/services.Tests` fakes it and reads a request with it. Added by [issue 18](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/18).

## Pros and Cons of the Options

### A generated `IRequestContext` injected into the service

* Good, because method signatures stay clean and a test can fake it.
* Bad, because a service must be registered for each request, or take it from a scope.

### A context parameter on every method

* Good, because the dependency is explicit.
* Bad, because every signature grows.

### Nothing generated

* Good, because there is no code to keep.
* Bad, because services depend on HTTP types.

## More Information

The owner chose this on 2026-11-28.
