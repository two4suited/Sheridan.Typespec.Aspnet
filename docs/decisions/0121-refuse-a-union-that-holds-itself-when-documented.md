---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Refuse a union that holds itself when a document is served

## Context and Problem Statement

For a C# union that holds itself through a model, ASP.NET Core's schema exporter never ends: a request for the OpenAPI document answers `500`, and where the cycle passes through a list or dictionary of a model, the process stops with a stack overflow ([issue 184](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/184)). It fails before any generated transformer runs. What does the emitter do?

## Considered Options

* Report an error when the `openapi` option is on
* Generate it and warn
* Write the union's schema by hand

## Decision Outcome

Chosen option: "Report an error when the `openapi` option is on", because a server whose document cannot be served should be known at compile time, and the option to serve none remains.

* `recursive-union` names a union, not `@discriminated`, that reaches itself through models and the lists and dictionaries they hold. Cycles that are served are not reported: through a case that is a list, through additional properties, or only in a merge-patch body.
* With `openapi: false` it is generated.

### Consequences

* Good, because nothing fails only when someone asks for the document.
* Bad, because such a spec, whose operations work, no longer compiles until the option is turned off.

### Confirmation

`test/diagnostics.test.ts`.

## Pros and Cons of the Options

### Generate it and warn

* Good, because the spec still compiles.
* Bad, because the whole document fails, for every operation, and some shapes stop the server.

### Write the union's schema by hand

* Good, because the document would be served.
* Bad, because the exporter fails before a transformer can replace the schema.

## More Information

Proposed by the agent.
