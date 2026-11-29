---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Read controller values with a generated binder

## Context and Problem Statement

[ADR 0073](0073-read-inputs-strictly.md) reads route, query and header values as the spec writes them, leaving plain strings, numbers and booleans to ASP.NET Core. MVC reads those differently from Minimal APIs: it turns an empty value into null, takes the first of repeated values and accepts numbers Minimal APIs refuse. How do controllers accept the same requests?

## Considered Options

* A generated model binder, named on each such parameter
* Declare every value as text and parse it in the action
* Leave MVC's rules, and document the differences

## Decision Outcome

Chosen option: "A generated model binder, named on each such parameter", because both styles then accept the same text, actions keep typed parameters, and your own controllers are not affected.

### Consequences

* Good, because validation attributes and the declared type stay on the parameter.
* Bad, because the generated code repeats rules that ASP.NET Core applies to Minimal APIs, which could change in a later .NET.
* Bad, because every such parameter carries a second attribute.

### Confirmation

The binding sample's HTTP tests run against both styles. Added by [issue 31](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/31).

## Pros and Cons of the Options

### Declare every value as text and parse it in the action

* Good, because no binder is needed.
* Bad, because the signature loses each type, and OpenAPI would need it declared again.

### Leave MVC's rules, and document the differences

* Good, because there is less generated code.
* Bad, because switching style would change which requests are accepted.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
