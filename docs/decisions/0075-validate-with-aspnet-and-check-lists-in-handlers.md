---
status: superseded by 0129
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Validate with ASP.NET Core, and check lists and cookies in handlers

## Context and Problem Statement

ASP.NET Core's Minimal API validation checks attributes on handler parameters and on the models they take. A list written as one value is bound as text, an absent exploded list is bound as empty, and a cookie is not a handler parameter. It also does not look inside dictionaries or unions. How is every constraint enforced?

## Considered Options

* ASP.NET Core's validation, with the handler checking what it cannot
* A generated validator for everything

## Decision Outcome

Chosen option: "ASP.NET Core's validation, with the handler checking what it cannot", because validation stays the framework's.

* `Add<Name>Api()` calls `AddValidation()` in the generated assembly.
* Single parameters carry the attributes of [ADR 0053](0053-generate-our-own-validation-attributes.md). Lists and cookies are checked once read, and answered with the same kind of problem.
* Constraints of models held in a dictionary or union report `constraint-not-checked`.

### Consequences

* Good, because nested and derived models are checked by ASP.NET Core.
* Bad, because a request that breaks constraints of both a body and a list reports them in two answers.
* Bad, because some nested constraints are only warned about.

### Confirmation

`test/dotnet/validation.Tests` sends invalid requests over HTTP and checks the service is not reached. Added by [issue 26](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/26).

## Pros and Cons of the Options

### A generated validator for everything

* Good, because it could reach every value and report all errors at once.
* Bad, because it replaces what ASP.NET Core does, and OpenAPI would not see it.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
