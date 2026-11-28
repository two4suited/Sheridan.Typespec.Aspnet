---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Override redeclared properties of the same type

## Context and Problem Statement

A derived model may redeclare a base property, for example to narrow it. C# cannot change the type of an inherited property with an `init` accessor. What is generated?

## Considered Options

* Override when the C# type is the same
* Report every redeclaration as an error

## Decision Outcome

Chosen option: "Override when the C# type is the same", because it covers the common cases with ordinary C#.

### Consequences

* Neutral, because a property the base requires stays required, even when narrowed to a literal, and the base's constraints still apply.
* Neutral, because the encoding and JSON name must be the same too.

### Confirmation

`test/dotnet/models.Tests` covers it. Added by [issue 88](https://github.com/two4suited/openapi.gen.serverside/issues/88).

## Pros and Cons of the Options

### Override when the C# type is the same

* Good, because narrowing to a literal, a new default or a new constraint works.
* Bad, because a change of C# type is still refused.

### Report every redeclaration as an error

* Good, because it is simple.
* Bad, because common specs cannot be generated.

## More Information

The owner chose this on 2026-11-28.
