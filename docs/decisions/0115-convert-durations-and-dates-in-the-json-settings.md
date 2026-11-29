---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Convert durations and dates in the JSON settings

## Context and Problem Statement

Durations and dates take their converters from attributes on model properties. A list or dictionary sent as a whole body has no property, so .NET's own formats were used: an ISO 8601 duration was refused, a date without an offset was read as local time, and UTC was written as `+00:00` ([issue 162](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/162)). Where do such values get their converters?

## Considered Options

* Add converters for `TimeSpan` and `DateTimeOffset` to the generated JSON settings
* Wrap each such body in a generated type
* Read and write such bodies by hand in each handler

## Decision Outcome

Chosen option: "Add converters for `TimeSpan` and `DateTimeOffset` to the generated JSON settings", because it covers every place without a property, in both styles, with little code.

* `JsonSetup.Configure` adds `Iso8601DurationConverter` and a `DateTimeConverter`, which reads RFC 3339 with an offset and writes an offset of none as `Z`.
* A property's attribute is still used before them. Where options are built for one encoding, its converter is put first.
* The served OpenAPI document describes these as `duration` and `date-time`.

### Consequences

* Good, because bodies follow the spec wherever the values are.
* Bad, because the host's own types follow it too: their `TimeSpan` is written as `PT1M30S`, and a date without an offset is refused. A converter of the host's must come before these, with `Converters.Insert(0, …)`.
* Bad, because a whole body with another `@encode` is not told apart: it is not applied, and `body-encoding-not-applied` warns of it.
* Bad, because the two kinds of date are not told apart there either: a `utcDateTime` keeps the offset it is given, and an `offsetDateTime` of no offset is written with `Z`. Each means the same instant.

### Confirmation

`test/dotnet/scalars.Tests` and the `type/array` and `type/dictionary` conformance scenarios.

## Pros and Cons of the Options

### Wrap each such body in a generated type

* Good, because the host's types would not change.
* Bad, because services would receive wrappers in place of arrays.

### Read and write such bodies by hand in each handler

* Good, because only generated code would change.
* Bad, because both styles would need their own binding and results.

## More Information

Proposed by the agent. Follows [ADR 0073](0073-read-inputs-strictly.md). The owner accepted it on 2026-11-29.
