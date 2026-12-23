---
status: accepted
date: 2026-12-23
decision-makers: Brian Sheridan
---

# Let the served document allow null on optional properties

## Context and Problem Statement

The OpenAPI document that ASP.NET Core serves allows `null` on optional properties, which the one `@typespec/openapi3` writes from the same spec does not. An optional property is a nullable type in C#. Should the served document say the same as the spec here?

## Considered Options

* Keep the `null` on optional properties, and check that the two documents agree everywhere else
* Remove it, so that the documents agree everywhere

## Decision Outcome

Chosen option: "Keep the `null` on optional properties", because the server reads a `null` there as a property that was left out, so the served document describes what it accepts. It never sends one: it leaves out a property that has no value.

Everywhere else the two documents allow `null` alike: on a property a merge patch can clear, on the items of a list that may be `null`, and on event data.

### Consequences

* Good, because no value the server accepts is described as refused.
* Bad, because a client generated from the served document has to expect a `null` in a response that never holds one.

### Confirmation

A test of the `openapi` sample compares where the two documents allow `null`.
