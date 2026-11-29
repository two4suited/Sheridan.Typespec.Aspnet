---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Describe controllers to OpenAPI with a convention

## Context and Problem Statement

[Issue 34](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/34) asks for explicit attributes on controller actions, and for the OpenAPI document to compare with the spec's. [ADR 0077](0077-describe-operations-with-metadata-and-a-transformer.md) describes endpoints with metadata that a transformer reads: types, constraints, headers and ranges of statuses, which attributes cannot hold. How are controllers described?

## Considered Options

* The same metadata, added to each action by a convention, beside the response attributes
* A generated attribute class for each action
* Attributes only, with a transformer of their own

## Decision Outcome

Chosen option: "The same metadata, added to each action by a convention, beside the response attributes", because one writer and one transformer then serve both styles. `[ProducesResponseType]` stays on the actions ([issue 32](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/32)), and each controller holds a `DocumentationAttribute` that adds names, summaries, tags and `DocumentedOperation` to the metadata of its actions.

### Consequences

* Good, because both documents are made from the same description.
* Bad, because an action does not show on itself all that its document says.

### Confirmation

The OpenAPI comparison test in `test/dotnet/openapi.Tests` runs against both styles.

## Pros and Cons of the Options

### A generated attribute class for each action

* Good, because the description would sit by the action.
* Bad, because it is a class for every operation.

### Attributes only, with a transformer of their own

* Good, because it is what a hand-written controller does.
* Bad, because attributes cannot hold the constraint objects and headers, and two transformers would have to agree.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
