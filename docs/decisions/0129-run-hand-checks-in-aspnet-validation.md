---
status: accepted, partly superseded by [0138](0138-send-problems-as-json-whatever-accept-says.md)
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Run the checks of unbound values within ASP.NET Core's validation

## Context and Problem Statement

[ADR 0075](0075-validate-with-aspnet-and-check-lists-in-handlers.md) leaves lists, cookies and text bodies to the handler, which runs only once ASP.NET Core's validation passes and stops at the first broken value. A request breaking constraints of a body and of a list is told of one at a time ([issue 251](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/251)). How does one problem name everything?

## Considered Options

* Count list items with an attribute, and have ASP.NET Core's validation run the other checks
* Replace ASP.NET Core's validation filter with a generated one on the operations that need it
* A generated validator for everything

## Decision Outcome

Chosen option: "Count list items with an attribute, and have ASP.NET Core's validation run the other checks", because validation stays the framework's and it writes the one problem. What ADR 0075 says is otherwise kept.

* `Add<Name>Api()` calls `AddValidation()` in the generated assembly.
* Single parameters carry the attributes of [ADR 0053](0053-generate-our-own-validation-attributes.md).
* A list the handler declares carries `SentItemCount`, which counts the items as they were sent.
* A cookie or a body read by hand has no parameter to carry an attribute. The operation gets a class derived from `RequestChecks` that reads and checks them. A Minimal API handler takes it as a parameter, which a generated `IValidatableInfoResolver` has validation run. A controller names it on the action, and the filter that checks the arguments runs it. Validation does not look at an `HttpContext` or `CancellationToken` parameter, so neither can carry the checks.
* The handler still checks what it reads, so that a default value, and a host that turns validation off, keep their checks.
* Constraints of models held in a dictionary or union report `constraint-not-checked`.

### Consequences

* Good, because every broken constraint is reported at once, and a value breaking two has both messages.
* Good, because these problems are written as those of other parameters, following `Accept`.
* Bad, because handlers of operations with such values gain a parameter, and a text body with constraints is held in memory to be read twice.
* Bad, because a value that cannot be read at all, such as a cookie that is not a number, is answered with 400 without listing the other errors, as for a parameter ASP.NET Core cannot bind.

### Confirmation

`test/dotnet/validation.Tests` sends requests breaking several kinds of value in both styles and compares the names in the problem.

## Pros and Cons of the Options

### Replace ASP.NET Core's validation filter

* Good, because one generated piece would check everything in both styles.
* Bad, because Minimal API operations would no longer be validated by the framework.

### A generated validator for everything

* Good, because it could reach every value.
* Bad, because it replaces what ASP.NET Core does, and OpenAPI would not see it.

## More Information

Proposed by the agent for [issue 251](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/251).
