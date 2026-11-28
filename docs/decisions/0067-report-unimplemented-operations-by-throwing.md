---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Report unimplemented operations by throwing

## Context and Problem Statement

A new stub must say that its operation is not implemented, but a result union holds only the responses the spec declares. How does a stub say it?

## Considered Options

* Throw, answered as 501
* Add a 501 case to every result

## Decision Outcome

Chosen option: "Throw, answered as 501", because results stay exactly as the spec says.

### Consequences

* Neutral, because `Use<Name>Api()` answers any `NotImplementedException` with a 501 problem response, also one thrown by other code.
* Neutral, because the exception is logged and its message is not sent.

### Confirmation

`test/dotnet/StubTests.cs` calls every stub, and `test/dotnet/services.Tests` reads the response. Added by [issue 21](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/21).

## Pros and Cons of the Options

### Throw, answered as 501

* Good, because interfaces and results do not change.
* Good, because it is ordinary C#.
* Bad, because the type does not show that it can happen.

### Add a 501 case to every result

* Good, because it is explicit.
* Bad, because every switch must handle a status the spec does not declare.

## More Information

The owner chose this on 2026-11-28.
