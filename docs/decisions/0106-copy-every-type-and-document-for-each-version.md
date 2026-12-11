---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Copy every type and write a document for each version

## Context and Problem Statement

[ADR 0020](0020-shape-service-interfaces-per-api-version.md) gives each version its own service interfaces and models. What happens to types that do not change, to types declared outside the service, and to the OpenAPI document?

## Considered Options

* Copy every type into each version, with one OpenAPI document for each version
* Share the types that are the same in several versions
* One OpenAPI document for all versions

## Decision Outcome

Chosen option: "Copy every type into each version, with one OpenAPI document for each version", because a change to one version then cannot change another, and one document cannot hold two operations that differ only in a query value or header.

* Each version is read from the snapshot TypeSpec makes of it, into the namespace `<Root>.<Version>`, named after the version enum member. Types declared outside the service go below the version too.
* Documents are served at `/openapi/<value>.json`, in lower case, with other characters than letters, digits, `.`, `_` and `-` written as `-`. There is no other document. Routes of an unversioned service in the same project are in every one, and versions of different services with the same name share one.
* An operation has the same `operationId` in each document. Its endpoint name, which an application needs to be unique, starts with the version.
* `@typespec/versioning` is an optional peer dependency.

### Consequences

* Good, because each contract is exact.
* Bad, because the generated project grows with every version, and a service shares logic between versions by hand, through types that differ.
* Bad, because a warning about a type may be reported once for each version (removed by [ADR 0162](0162-report-each-warning-once-for-its-place-in-the-spec.md)).

## Pros and Cons of the Options

### Share the types that are the same in several versions

* Good, because there is less code.
* Bad, because a type's name and identity would change when a later version changes it.

### One OpenAPI document for all versions

* Good, because there is one address.
* Bad, because operations chosen by a query value or header would collide.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-29.
