---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Read JSON property names exactly and ignore unknown ones

## Context and Problem Statement

ASP.NET Core matches JSON names without regard to case and ignores unknown properties. What does generated code do?

## Considered Options

* Match names exactly and ignore unknown properties
* Keep ASP.NET Core's defaults
* Match exactly and refuse unknown properties

## Decision Outcome

Chosen option: "Match names exactly and ignore unknown properties", because it follows the spec without punishing extra fields.

### Consequences

* Bad, because it differs from a default ASP.NET Core app.

### Confirmation

`test/dotnet/models.Tests` checks both. Added by [issue 15](https://github.com/two4suited/openapi.gen.serverside/issues/15).

## Pros and Cons of the Options

### Match names exactly and ignore unknown properties

* Good, because it matches the names in the spec and OpenAPI, and names differing only by case work.
* Good, because adding a property does not break older servers.
* Bad, because clients that relied on loose casing fail.

### Keep ASP.NET Core's defaults

* Good, because it is lenient and familiar.
* Bad, because names differing only by case throw.

### Match exactly and refuse unknown properties

* Good, because mistakes are reported.
* Bad, because clients sending extra fields fail.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
