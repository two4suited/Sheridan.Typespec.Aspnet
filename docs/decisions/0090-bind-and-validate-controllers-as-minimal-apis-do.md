---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Bind bodies and validate in controllers as Minimal APIs do

## Context and Problem Statement

[Issue 33](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/33) asks both styles to enforce the same constraints and answer a bad request alike. MVC reads JSON bodies and validates by its own rules: its problem bodies name other keys, report what Minimal APIs answer without details, check values in dictionaries, skip a list's own constraint when an item fails, and answer JSON naming no kind of an abstract model with 500. How do controllers match?

## Considered Options

* Generated binders and a filter that use what Minimal APIs use
* Reshape MVC's problem details after its own validation
* Change the Minimal API style to match MVC
* Leave the differences, and document them

## Decision Outcome

Chosen option: "Generated binders and a filter that use what Minimal APIs use", because the same input then gets the same answer, using ASP.NET Core's validation in both styles ([ADR 0075](0075-validate-with-aspnet-and-check-lists-in-handlers.md)).

* `WireBodyBinder` reads a JSON body with the HTTP JSON options, and `WireValueBinder` ([ADR 0088](0088-read-controller-values-with-a-generated-binder.md)) throws on a missing or unreadable value. Both failures reach the middleware, which answers a plain problem.
* The binders tell MVC not to validate what they bind. A filter on each controller validates the arguments with `ValidationOptions`, as `AddValidation()` does for endpoints.
* `AddValidation()` finds the types to check from calls that map endpoints, so each controller with a body holds a method that is never called and maps one.
* While a refused request is answered, the action is set aside, so that MVC's problem writer does not leave out the errors.

### Consequences

* Good, because MVC's settings are left as the host has them, so [ADR 0087](0087-return-iactionresult-from-controller-actions.md)'s controllers change nothing for your own.
* Bad, because the automatic 400 of `[ApiController]`, which the issue names, plays no part.
* Bad, because the method that is never called depends on how the validation generator finds types.
* Bad, because the generated binder and filter repeat what ASP.NET Core does for endpoints, which a later .NET could change.

### Confirmation

`test/dotnet/validation.Tests` sends the same bad requests to both styles and expects the same status and problem. Added by [issue 33](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/33).

## Pros and Cons of the Options

### Reshape MVC's problem details after its own validation

* Good, because MVC's validation stays in charge.
* Bad, because MVC checks other values, so the same constraints would not be enforced.

### Change the Minimal API style to match MVC

* Good, because controllers would need less generated code.
* Bad, because the style recommended and built first would change for the other.

### Leave the differences, and document them

* Good, because there is nothing to build.
* Bad, because the issue is not met.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
