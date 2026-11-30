---
status: accepted, partly superseded by [0135](0135-allow-null-only-at-nullable-uses-of-an-enum.md)
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Read string enums with a generated converter

## Context and Problem Statement

.NET's `JsonStringEnumConverter` accepts comma-separated names and padded names, so a value the spec does not declare can reach a service ([issue 122](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/122)). It was kept because ASP.NET Core lists an enum's values in OpenAPI only for .NET's own converters. How are only declared values accepted?

## Considered Options

* A generated converter, with a schema transformer that lists the values
* Check the text of parameters before .NET reads it
* Keep .NET's converter, and document what it accepts

## Decision Outcome

Chosen option: "A generated converter, with a schema transformer that lists the values", because it covers bodies and parameters in one place.

### Consequences

* Good, because only a declared name is read, in bodies, parameters and dictionary keys.
* Bad, because the generated transformer must list the values, also inside lists and dictionaries, where ASP.NET Core would otherwise leave them out.
* Bad, because ASP.NET Core shares one schema per enum. When a nullable use adds `null` to it, uses that may not be `null` are shown as allowing it. Superseded by [ADR 0135](0135-allow-null-only-at-nullable-uses-of-an-enum.md).
* Bad, because code that relies on `StringEnumConverter<T>` being a `JsonStringEnumConverter<T>` no longer compiles.

### Confirmation

`test/dotnet/binding.Tests` and `test/dotnet/unions.Tests` send values that are not declared. `test/dotnet/openapi.Tests` compares the served document with `@typespec/openapi3`.

## Pros and Cons of the Options

### Check the text of parameters before .NET reads it

* Good, because OpenAPI needs no change.
* Bad, because bodies would still accept the values.

### Keep .NET's converter, and document what it accepts

* Good, because there is less generated code.
* Bad, because services must check values the type says cannot happen.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
