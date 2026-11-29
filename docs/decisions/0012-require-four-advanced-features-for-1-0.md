---
status: superseded by 0109
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Require versioning, pagination, files and streaming for 1.0

## Context and Problem Statement

Beyond basic operations, models, validation and errors, which features must the first stable release include?

## Considered Options

* All four: versioning, pagination, files and multipart, streaming and server-sent events
* A subset, deferring the rest

## Decision Outcome

Chosen option: "All four: versioning, pagination, files and multipart, streaming and server-sent events", because the owner selected every feature offered.

### Consequences

* Good, because 1.0 covers the main HTTP features.
* Bad, because 1.0 takes longer.

### Confirmation

Tracked in [issue 44](https://github.com/two4suited/openapi.gen.serverside/issues/44), [issue 45](https://github.com/two4suited/openapi.gen.serverside/issues/45), [issue 46](https://github.com/two4suited/openapi.gen.serverside/issues/46), [issue 47](https://github.com/two4suited/openapi.gen.serverside/issues/47), [issue 48](https://github.com/two4suited/openapi.gen.serverside/issues/48). Service shapes for versioning and streaming are decided in [issue 64](https://github.com/two4suited/openapi.gen.serverside/issues/64).

## Pros and Cons of the Options

### All four: versioning, pagination, files and multipart, streaming and server-sent events

* Good, because 1.0 covers the main HTTP features.
* Bad, because 1.0 takes longer, and versioning and streaming affect service shapes.

### A subset, deferring the rest

* Good, because 1.0 ships sooner.
* Bad, because some features would be missing from 1.0.

## More Information

The owner chose from the options offered. The agent drafted the context, drivers, pros and cons.
