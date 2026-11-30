---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Read operation ids from the OpenAPI library when it is installed

## Context and Problem Statement

The served OpenAPI document ignored `@operationId`, which `@typespec/openapi` declares ([issue 117](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/117)). How does the emitter read it?

## Considered Options

* Load `@typespec/openapi` when it is installed, as an optional peer dependency
* Require the library
* Keep ignoring the decorator

## Decision Outcome

Chosen option: "Load `@typespec/openapi` when it is installed", because a spec that uses the decorator imports the library, and others need nothing more. It is how `@typespec/versioning` is read ([0106](0106-copy-every-type-and-document-for-each-version.md)).

* The id names the operation in the served document only. Endpoint names, which an application needs to be unique, stay generated.

### Consequences

* Good, because specs without the decorator gain no dependency.
* Bad, because two operations given one id are not refused.

### Confirmation

The `openapi` sample names an operation, and its comparison checks the ids.

## Pros and Cons of the Options

### Require the library

* Good, because there is one way to load it.
* Bad, because every user must install it.

### Keep ignoring the decorator

* Good, because nothing is added.
* Bad, because the two documents name operations differently.

## More Information

Proposed by the agent.
