---
status: accepted
date: 2026-11-30
decision-makers: Brian Sheridan
---

# Send a problem as JSON whatever the request's `Accept` header says

## Context and Problem Statement

ASP.NET Core writes problem details only where the request's `Accept` header allows JSON. Otherwise a failure the server answers ([ADR 0076](0076-answer-failures-with-problem-details.md)) came as plain text or with no body, while a few kinds, such as validation errors, were still JSON, one of them as `application/json` ([issue 252](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/252)). What does a caller that excludes JSON get?

## Considered Options

* Always send the JSON problem
* Follow `Accept`, as ASP.NET Core does

For sending it:

* A generated writer of problems that takes those no other writer takes
* Middleware that rewrites the request's `Accept` header
* A generated `IProblemDetailsService` in place of ASP.NET Core's

## Decision Outcome

Chosen option: "Always send the JSON problem", in both styles, because a caller then learns what failed, in one format, and HTTP lets a server answer with a type the request did not ask for.

It is done by "a generated writer of problems", because every failure already goes through ASP.NET Core's writers, and nothing of the request or of the host's services is changed.

* `Add<Name>Api()` registers the writer, a private class of `<Name>ApiExtensions`. It writes a problem only where no other writer says it can.
* It writes as ASP.NET Core's writer does: the title and type of the status, a `traceId`, the host's `CustomizeProblemDetails`, the HTTP JSON options and `application/problem+json`.
* A writer the host registers keeps the problems it takes, whenever it is registered.
* With `controllers`, MVC's writer would take the problem of an action and write it as the host's output formatters allow. The generated writer is registered first and takes those of generated actions from it. Problems of the host's own controllers are left to MVC.
* In development, ASP.NET Core's developer page still answers a request that accepts `text/html`.
* A response the spec declares is not changed.

### Consequences

* Good, because binding and validation errors, `401`, `403`, `404`, `405`, `415`, `501` and unhandled errors are answered alike, in both styles.
* Good, because XML formatters added to a host no longer turn a `401` or `403` of a generated controller into XML.
* Neutral, because the host's own endpoints are answered so too: a browser at an unknown address is shown JSON, not a line of text.
* Neutral, because in development a request that excludes JSON, and does not accept `text/html`, gets a problem holding the exception's details, not plain text.
* Bad, because a client can notice the change, so it is listed as breaking in the release notes.
* Bad, because the generated writer repeats what ASP.NET Core's does, which a later .NET may change.

### Confirmation

`test/dotnet/results.Tests`, `validation.Tests`, `auth.Tests` and `services.Tests` send requests whose `Accept` header excludes JSON, in both styles.

## Pros and Cons of the Options

### Follow `Accept`

* Good, because it is what ASP.NET Core does, and no code is generated.
* Bad, because a caller asking for another format learns only the status.
* Bad, because failures were not answered alike.

### Middleware that rewrites `Accept`

* Good, because ASP.NET Core's writer would do the writing.
* Bad, because the host's code, and negotiation of other responses, would no longer see what was sent.

### A generated `IProblemDetailsService`

* Good, because one piece would decide every problem.
* Bad, because a host that registers problem details first, or its own service, would replace it or be replaced.

## More Information

The owner chose to always send the JSON problem for [issue 252](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/252). The agent proposed how, and the treatment of the developer page, of writers of the host and of controllers. It replaces what [ADR 0129](0129-run-hand-checks-in-aspnet-validation.md) says of its problems following `Accept`.
