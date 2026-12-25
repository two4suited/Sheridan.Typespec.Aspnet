---
status: accepted
date: 2026-12-25
decision-makers: Claude
---

# Say why a request cannot be read

## Context and Problem Statement

A request that could not be read got a problem with no more than "Bad Request", and the reason was logged at `Debug` only ([issue 410](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/410)). A client's developer could not tell a missing property from a wrong type.

## Considered Options

* Send a reason in `detail`, in every environment
* Send it in development only
* Keep sending none, and document the log category

## Decision Outcome

Chosen option: "Send a reason in `detail`, in every environment", as ASP.NET Core's `[ApiController]` and `@typespec/http-server-js` do, and as the client needs it where the request is made.

* Only words that name nothing of the server's: the messages of the generated code, told apart by the type of exception it throws (a subclass of `BadHttpRequestException`), not by their text, ASP.NET Core's binding messages said again without their C# types, the JSON path of a value, and the names of missing properties.
* The message of a `JsonException` is not sent, as it can name types.
* A `BadHttpRequestException` of a service or middleware is not read, whatever its message or inner exception.
* Where ASP.NET Core or the server refuses a request without throwing, there is no detail.
* A refused request, such as a `403` from another site, gets no detail.
* The log stays at `Debug`, as these are the sender's mistakes.

### Consequences

* Good, because the sender can fix the request.
* Bad, because a host that wants to send nothing has to clear `detail` in `CustomizeProblemDetails`.
* Bad, because the names of missing properties are read from the text of the exception, so another version of .NET may leave them out. The .NET tests would show it.
