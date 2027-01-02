---
status: accepted, partly superseded by [0200](0200-refuse-thousands-separators-nan-and-infinity.md)
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Read path, query, header and cookie values as the spec writes them

## Context and Problem Statement

ASP.NET Core parses handler parameters with each type's own rules. It reads dates without an offset as local time, does not know the spec's names of enum values or its encodings, and takes durations as clock times. How are inputs read?

## Considered Options

* ASP.NET Core's parsing for text, numbers and booleans; generated parsing for the rest
* ASP.NET Core's parsing for every type it knows
* Bind every value as text

## Decision Outcome

Chosen option: "ASP.NET Core's parsing for text, numbers and booleans; generated parsing for the rest", because it reads values as JSON does where .NET differs, and keeps plain types visible to ASP.NET Core.

* Other values are bound as text and read with the same converters as JSON. What cannot be read gets 400.
* A list written as one value is split at commas; an exploded query list is bound as repeated values.
* Cookies, and text and byte bodies, are read from the request, as Minimal APIs cannot bind them.

### Consequences

* Good, because a value is read the same way in a body and in a route, and by both styles.
* Bad, because OpenAPI sees values read as text as strings, which [issue 28](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/28) must correct.
* Neutral, because numbers and booleans follow .NET, which accepts `True`, and `NaN` for floating point.
* Bad, because an empty exploded list cannot be told from one not sent, and is given as absent or as the default.

### Confirmation

`test/dotnet/binding.Tests` calls every location and encoding over HTTP. Added by [issue 24](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/24).

## Pros and Cons of the Options

### ASP.NET Core's parsing for every type it knows

* Good, because there is less generated code.
* Bad, because dates, durations and enums would not follow the spec.

### Bind every value as text

* Good, because there is one rule.
* Bad, because every parameter would be a string to OpenAPI.

## More Information

[Issue 24](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/24) asked for the binding. The agent chose the parsing.

The owner accepted this on 2026-11-28.
