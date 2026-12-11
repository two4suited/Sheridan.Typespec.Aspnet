---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Answer each result case with an ASP.NET Core result type

## Context and Problem Statement

[ADR 0023](0023-nest-results-beyond-six-responses.md) has handlers return `Results<>` of typed results. ASP.NET Core has a type for only some statuses, none that carries headers, and none for bytes with a status other than 200. Which type answers each case?

## Considered Options

* ASP.NET Core's types where they fit, with generated code only where none does
* A generated result type for every case

## Decision Outcome

Chosen option: "ASP.NET Core's types where they fit, with generated code only where none does", because handlers and their tests see the familiar types.

* A status with its own type uses it, such as `Ok<T>` or `NotFound`. Other statuses, ranges, defaults and JSON content types other than `application/json` use `JsonHttpResult<T>` or `StatusCodeHttpResult`.
* Cases that answer with one type share its place in `Results<>`.
* Headers are set on the response by a generated helper that returns the result.
* Text uses `ContentHttpResult`, and bytes a generated `BytesHttpResult`.
* A response with several content types is sent as the first that names no wildcard (amended by [ADR 0164](0164-send-the-content-type-the-request-accepts.md): it follows the request's `Accept` header).

### Consequences

* Good, because unit tests assert on ASP.NET Core's own types.
* Bad, because `JsonHttpResult<T>` and `StatusCodeHttpResult` carry no OpenAPI metadata, which [issue 28](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/28) must add.
* Bad, because a service cannot choose among several content types of one response (removed by ADR 0164).
* Bad, because a header is on the response context, not in the result a unit test receives.

### Confirmation

`test/dotnet/results.Tests` calls every kind of response over HTTP. Added by [issue 25](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/25).

## Pros and Cons of the Options

### A generated result type for every case

* Good, because headers and metadata would travel with the result.
* Bad, because it is much more generated code, and tests would see only our types.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
