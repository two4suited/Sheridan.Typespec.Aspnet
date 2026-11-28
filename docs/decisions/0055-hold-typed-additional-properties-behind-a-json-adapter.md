---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Hold typed additional properties behind a JSON adapter

## Context and Problem Statement

System.Text.Json collects unknown properties only as `JsonElement` or `object`. How does generated code expose them with the spec's type?

## Considered Options

* A typed dictionary, adapted to JSON by a second member
* A converter generated for each such model
* A `JsonElement` dictionary

## Decision Outcome

Chosen option: "A typed dictionary, adapted to JSON by a second member", because it gives typed members with little generated code.

### Consequences

* Bad, because a schema built from the C# types may not describe the value type.

### Confirmation

`test/dotnet/models.Tests` round trips them. Added by [issue 82](https://github.com/two4suited/openapi.gen.serverside/issues/82).

## Pros and Cons of the Options

### A typed dictionary, adapted to JSON by a second member

* Good, because the model's own member is typed and a wrong value fails reading.
* Good, because other serialization stays as .NET does it.
* Bad, because a public `__AdditionalJson` member exists for the serializer.
* Bad, because values are converted with the generated settings, not the caller's.

### A converter generated for each such model

* Good, because no extra member is needed.
* Bad, because it must repeat everything the serializer does for the other properties.

### A `JsonElement` dictionary

* Good, because it is built in.
* Bad, because it is loosely typed and accepts any value.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
