---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Answer failures the spec does not declare with problem details

## Context and Problem Statement

A request can fail before a service sees it, and a service can throw. What do those responses hold, and what happens to the errors the spec declares?

## Considered Options

* Problem details for the framework's failures; declared responses as the spec writes them
* Problem details for every error, including declared ones

## Decision Outcome

Chosen option: "Problem details for the framework's failures; declared responses as the spec writes them", because a declared body must match the spec.

* `Use<Name>Api()` adds `UseExceptionHandler()` outside development and `UseStatusCodePages()`.
* A request that cannot be bound throws in every environment, and the middleware answers it with a problem, including JSON that names no kind of an abstract model.
* A result of a service keeps the body the spec gives it, or none: status code pages are turned off once a request is bound.
* `@error` models are sent as declared, with the content type the spec names.

### Consequences

* Good, because exception details appear only in development, on ASP.NET Core's developer page.
* Neutral, because a host's own endpoints also get status code pages.
* Bad, because a request that cannot be read is answered with a problem even where the spec declares another body for 400.

### Confirmation

`test/dotnet/results.Tests` checks these responses in production and development. Added by [issue 27](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/27).

## Pros and Cons of the Options

### Problem details for every error, including declared ones

* Good, because every error has one shape.
* Bad, because it contradicts the spec.

## More Information

[Issue 27](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/27) set the middleware. The agent proposed the treatment of declared errors. The owner accepted it on 2026-11-28.
