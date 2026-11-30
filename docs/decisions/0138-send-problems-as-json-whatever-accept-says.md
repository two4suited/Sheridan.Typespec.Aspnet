---
status: accepted
date: 2026-11-30
decision-makers: Brian Sheridan
---

# Send the problems of generated endpoints as JSON whatever `Accept` says

## Context and Problem Statement

ASP.NET Core writes problem details only where the request's `Accept` header allows JSON. Otherwise a failure the server answers ([ADR 0076](0076-answer-failures-with-problem-details.md)) came as plain text or with no body, while a few kinds, such as validation errors, were still JSON, one of them as `application/json` ([issue 252](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/252)). What does a caller that excludes JSON get, and on which endpoints?

## Considered Options

What is sent:

* Always send the JSON problem
* Follow `Accept`, as ASP.NET Core does

Where:

* Generated endpoints only
* Every endpoint of the host, and unknown addresses

How:

* A generated writer of problems, for generated endpoints
* Middleware that rewrites the request's `Accept` header
* A generated `IProblemDetailsService` in place of ASP.NET Core's

## Decision Outcome

Chosen option: "Always send the JSON problem", for "generated endpoints only", in both styles, because a caller of the API then learns what failed, in one format, and what the host's developer wrote answers as before. HTTP lets a server answer with a type the request did not ask for.

It is done by "a generated writer of problems", because the failures of an endpoint go through ASP.NET Core's writers, and nothing of the request or of the host's services is changed.

* `Add<Name>Api()` registers the writer, a private class of `<Name>ApiExtensions`. It takes a problem only where the endpoint of the request is generated: a route marked by its endpoint class, whoever maps it, or an action of a generated controller. For an unhandled error, it is the endpoint the exception handler remembers.
* It leaves such a problem to another writer that can write it, the host's and ASP.NET Core's among them, in the order registered. MVC's is passed over, as it follows the host's output formatters. Otherwise it writes as ASP.NET Core's does: the title and type of the status, a `traceId`, the host's `CustomizeProblemDetails`, the HTTP JSON options and `application/problem+json`.
* The host's own endpoints and controllers, unknown addresses, and their development behaviour are not changed.
* In development, ASP.NET Core's developer page still answers a request that accepts `text/html`.
* A response the spec declares is not changed.

### Why it is a fix

[ADR 0124](0124-promise-compatibility-from-1-0.md) allows a minor version to correct generated code, listing it as breaking where it can be noticed. The owner judged this such a fix, for 1.1: the server is to answer its failures with a problem ([ADR 0076](0076-answer-failures-with-problem-details.md)), and its generated endpoints did not where `Accept` excluded JSON. Nothing the host's developer wrote answers differently.

### Not covered

A `404`, `405` or `415` that routing answers still follows `Accept`, at the path of a generated route too. Routing chooses an endpoint of its own for these, which does not say whose routes it turned down. Matching the path again would be a guess where routes of the host and of the API share one, and could change what the host's endpoints answer.

### Consequences

* Good, because binding and validation errors, `401`, `403`, `501` and unhandled errors of the API are answered alike, in both styles.
* Good, because XML formatters of a host no longer turn a problem of a generated controller into XML.
* Neutral, because a problem that the host's middleware raises for a request to a generated endpoint counts as the endpoint's.
* Neutral, because in development a request to a generated endpoint that excludes JSON, and does not accept `text/html`, gets a problem holding the exception's details, not plain text.
* Bad, because a caller that excludes JSON still gets text or nothing for a wrong method or content type.
* Bad, because a client can notice the change, so it is listed as breaking in the release notes.
* Bad, because the generated writer repeats what ASP.NET Core's does, which a later .NET may change.

### Confirmation

`test/dotnet/results.Tests`, `validation.Tests`, `auth.Tests` and `binding.Tests` send requests whose `Accept` header excludes JSON to generated endpoints, in both styles. `results.Tests` also sends them to endpoints and a controller of the host, and to unknown addresses.

## Pros and Cons of the Options

### Follow `Accept`

* Good, because it is what ASP.NET Core does, and no code is generated.
* Bad, because a caller asking for another format learns only the status.
* Bad, because failures were not answered alike.

### Every endpoint of the host

* Good, because the `404`, `405` and `415` of routing would be covered.
* Bad, because it changes what the developer's own endpoints answer, which no fix to generated code needs.

### Middleware that rewrites `Accept`

* Good, because ASP.NET Core's writer would do the writing.
* Bad, because the host's code, and negotiation of other responses, would no longer see what was sent.

### A generated `IProblemDetailsService`

* Good, because one piece would decide every problem.
* Bad, because a host that registers problem details first, or its own service, would replace it or be replaced.

## More Information

The owner chose to always send the JSON problem for [issue 252](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/252), and, after a review, to limit it to generated endpoints. The agent proposed how, and the treatment of the developer page and of other writers. It replaces what [ADR 0129](0129-run-hand-checks-in-aspnet-validation.md) says of its problems following `Accept`.
