---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Pass operation inputs as plain parameters

## Context and Problem Statement

How do an operation's path, query and header values and its body reach a service method?

## Considered Options

* Plain parameters
* One request record

## Decision Outcome

Chosen option: "Plain parameters", because it is the familiar shape.

### Consequences

* Neutral, because the body follows the other inputs and `CancellationToken` comes last.

### Confirmation

`test/dotnet/services.Tests` implements such methods. Added by [issue 16](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/16).

## Pros and Cons of the Options

### Plain parameters

* Good, because it is familiar C#.
* Bad, because adding an optional input changes the signature.

### One request record

* Good, because signatures stay stable.
* Bad, because every operation adds a type.

## More Information

The owner chose this on 2026-11-28.
