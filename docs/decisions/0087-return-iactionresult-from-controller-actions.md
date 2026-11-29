---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Return IActionResult from controller actions

## Context and Problem Statement

The `controllers` style turns the result a service returns into a response. What does a generated action return, and which result types answer each case?

## Considered Options

* `IActionResult`, answered with MVC's action results
* `ActionResult<T>` where an operation has one success body
* `Results<>` of typed results, as the Minimal API handlers return ([ADR 0074](0074-answer-with-aspnet-result-types.md))

## Decision Outcome

Chosen option: "`IActionResult`, answered with MVC's action results", because it is how controllers are usually written.

* A JSON body uses the status's own type, such as `OkObjectResult`, or `ObjectResult`. The declared type is set, so that a derived model keeps its discriminator, and so is the content type, so that the request's `Accept` header does not choose another.
* A status below 400 without a body uses `ControllerBase` helpers, such as `NoContent()`.
* A status of 400 or above without a body, or one the service chooses, uses the generated `BodilessActionResult`, which only sets the status. `[ApiController]` would turn `NotFound()` into a problem details body that the spec does not declare.
* A JSON body that is `null` also uses `BodilessActionResult`, as MVC would answer it with 204.
* Text uses `ContentResult`, and bytes a generated `BytesActionResult`.
* Headers are set by the same generated helper as in the Minimal API style.

### Consequences

* Good, because the output reads like a hand-written controller.
* Bad, because the response mapping is written twice. The choice of body kind and the headers are shared, and tests must show that both styles answer alike.
* Bad, because the signature says nothing of the responses, so [issue 34](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/34) must declare each with `[ProducesResponseType]`.
* Bad, because a unit test must read an `IActionResult` to learn what was answered.

### Confirmation

The `results` sample's HTTP tests run against both styles. Added by [issue 30](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/30).

## Pros and Cons of the Options

### `ActionResult<T>` where an operation has one success body

* Good, because ASP.NET Core would document that body from the signature.
* Bad, because actions would differ from one another.

### `Results<>` of typed results

* Good, because the response mapping and OpenAPI metadata could be shared.
* Bad, because it is not how controllers are usually written.

## More Information

The owner first chose `Results<>` on 2026-11-28, before any controller was generated, and then chose `IActionResult` the same day. The agent drafted the details, options, pros and cons.
