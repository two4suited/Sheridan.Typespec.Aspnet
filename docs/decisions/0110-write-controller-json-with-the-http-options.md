---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Write controller JSON with the HTTP JSON options

## Context and Problem Statement

Generated controllers read a JSON body with the HTTP JSON options ([ADR 0090](0090-bind-and-validate-controllers-as-minimal-apis-do.md)) but wrote responses with MVC's, where Minimal APIs use the HTTP options for both. A host that changed one set got different answers from the two styles ([issue 140](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/140)). How are controller responses written with the HTTP options?

## Considered Options

* A generated output formatter named by each JSON result
* A result filter on each generated controller that sets the formatter
* A generated result type in place of MVC's
* Copy the HTTP options over MVC's for the whole application

## Decision Outcome

Chosen option: "A generated output formatter named by each JSON result", because only the generated responses change, and actions keep returning the result types of [ADR 0087](0087-return-iactionresult-from-controller-actions.md).

* `HttpJsonOutputFormatter` finds the HTTP JSON options of the request and writes with ASP.NET Core's `SystemTextJsonOutputFormatter`.
* Each `ObjectResult` an action makes lists it in `Formatters`.
* `AddGeneratedJson()` still applies the generated settings to MVC's options, for the host's own controllers.

### Consequences

* Good, because both styles follow the same setting, and the host's own controllers are not affected.
* Bad, because MVC output formatters and MVC JSON settings of the host no longer change the generated responses. A host that relied on them must move them to the HTTP JSON options.
* Bad, because a unit test sees a formatter on each result.

### Confirmation

`test/dotnet/results.Tests` runs a host with its own HTTP JSON settings against both styles. Added by [issue 140](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/140).

## Pros and Cons of the Options

### A result filter on each generated controller that sets the formatter

* Good, because the actions would not change.
* Bad, because it would have to tell the results the actions made from those of the host's filters.

### A generated result type in place of MVC's

* Good, because no formatter selection would be involved.
* Bad, because actions would no longer return types such as `OkObjectResult`.

### Copy the HTTP options over MVC's for the whole application

* Good, because little would be generated.
* Bad, because the host's own controllers would change.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-29.
