---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Return C# union types from service methods

## Context and Problem Statement

How should a service method report outcomes such as not found or conflict?

## Decision Drivers

* The compiler should check outcomes
* Services should not depend on HTTP result types

## Considered Options

* C# 15 union type per operation
* Generated result class per operation
* Success value, with exceptions for errors

## Decision Outcome

Chosen option: "C# 15 union type per operation", because the owner chose it.

### Consequences

* Good, because endpoints and controllers can map each case to HTTP.
* Bad, because each response needs its own case type, since two identical payload types cannot be told apart.
* Bad, because it ties the output to .NET 11 or later.

### Confirmation

The spike in [issue 5](https://github.com/two4suited/openapi.gen.serverside/issues/5) proves the approach before [issue 17](https://github.com/two4suited/openapi.gen.serverside/issues/17) generates it. If unions prove unworkable, a new record supersedes this one.

## Pros and Cons of the Options

### C# 15 union type per operation

* Good, because only declared responses can be returned and switches can be exhaustive.
* Good, because the syntax is compact.
* Bad, because the feature is new in .NET 11 and least proven.
* Bad, because value-type cases are boxed and a default union holds null; the effect on generated code is checked in [issue 5](https://github.com/two4suited/openapi.gen.serverside/issues/5).

### Generated result class per operation

* Good, because it lists only declared responses without a new language feature.
* Bad, because it needs more generated code.

### Success value, with exceptions for errors

* Good, because signatures are simpler.
* Bad, because the compiler cannot check error outcomes.

## More Information

[C# union types](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/union). How streaming results appear in a union is still open ([issue 64](https://github.com/two4suited/openapi.gen.serverside/issues/64)).

The owner chose from the options offered. The agent drafted the context, drivers, pros and cons.
