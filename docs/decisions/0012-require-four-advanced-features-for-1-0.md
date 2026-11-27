---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Require versioning, pagination, files and streaming for 1.0

## Context and Problem Statement

Beyond basic operations, models, validation and errors, which features must the first stable release include?

## Considered Options

* API versioning
* Pagination
* Files and multipart
* Streaming and server-sent events

## Decision Outcome

Chosen option: "All four", because the owner requires each of them in 1.0. Each could have been selected or deferred.

### Consequences

* Good, because 1.0 covers the main HTTP features.
* Bad, because 1.0 takes longer.

### Confirmation

Tracked in [issue 44](https://github.com/two4suited/openapi.gen.serverside/issues/44), [issue 45](https://github.com/two4suited/openapi.gen.serverside/issues/45), [issue 46](https://github.com/two4suited/openapi.gen.serverside/issues/46), [issue 47](https://github.com/two4suited/openapi.gen.serverside/issues/47), [issue 48](https://github.com/two4suited/openapi.gen.serverside/issues/48).

## Pros and Cons of the Options

### API versioning

* Good, because APIs can evolve.
* Bad, because it affects service shapes.

### Pagination

* Good, because list operations are common.
* Bad, because several paging styles need support.

### Files and multipart

* Good, because uploads and downloads work.
* Bad, because streaming bodies and size limits need care.

### Streaming and server-sent events

* Good, because long-running responses work.
* Bad, because it affects result types.
