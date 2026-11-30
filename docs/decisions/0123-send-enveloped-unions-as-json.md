---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Send a `@discriminated` union in an envelope as JSON

## Context and Problem Statement

A `@discriminated` union with a string case, used as a body, was refused as `application/json, text/plain` ([issue 191](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/191)). TypeSpec's HTTP library infers a content type from each case, though in an envelope the value is always a JSON object. What does the server take and send?

## Considered Options

* JSON only, unless the spec names the content type
* Keep refusing it, and say to name the content type
* Take and send both content types

## Decision Outcome

Chosen option: "JSON only", because it is the only form the union has, and the spec then works as written. Brian Sheridan chose it.

* Where a body's content type is not named, a union in an envelope, also with `null`, is `application/json`.
* So a shared route can tell such a body from a `text/plain` one.
* A named content type is not changed. A union without an envelope holds only models, which TypeSpec already makes JSON.

### Consequences

* Good, because such a spec compiles without a header added only for this server.
* Bad, because the served document lists only `application/json`, where `@typespec/openapi3` lists the types of the cases, such as `text/plain`, instead or as well.
* Bad, because a client sending the JSON object as `text/plain` gets `415`.

### Confirmation

`test/model.test.ts` and `test/dotnet/unions.Tests`.

## Pros and Cons of the Options

### Keep refusing it

* Good, because the server never differs from the spec's content types.
* Bad, because every such operation needs two headers added.

### Take and send both content types

* Good, because the document would match the spec's.
* Bad, because a JSON object sent as `text/plain` is not text.
