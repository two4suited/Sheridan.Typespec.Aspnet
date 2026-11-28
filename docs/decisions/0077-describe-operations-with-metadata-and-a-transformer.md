---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Describe operations to OpenAPI with metadata and a transformer

## Context and Problem Statement

ASP.NET Core's OpenAPI document is built from handler signatures and typed results. These do not show values read as text, cookies, bodies read by hand, response headers, ranges, some statuses, constraints or encodings. How does the served document match the spec?

## Considered Options

* ASP.NET Core's document, completed by generated metadata and transformers
* Serving the document `@typespec/openapi3` writes
* Writing the whole document from the emitter

## Decision Outcome

Chosen option: "ASP.NET Core's document, completed by generated metadata and transformers", because the document then describes the running server.

* Each endpoint is named `<Group>_<operation>`, with its summary and description.
* A generated metadata record lists what the handler does not show, and a transformer applies it; another adds constraints and encodings to schemas.
* The document is served in development only, as ASP.NET Core's templates do. `openapi: false` leaves it and its package out.

### Consequences

* Good, because routes, parameters and models come from the running code.
* Bad, because the generated project takes the `Microsoft.AspNetCore.OpenApi` package.
* Bad, because encoded values inside lists and dictionaries, and operations sharing a route, are not fully described.

### Confirmation

`test/dotnet/openapi.Tests` compares the served document with the one `@typespec/openapi3` writes. Added by [issue 28](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/28).

## Pros and Cons of the Options

### Serving the document `@typespec/openapi3` writes

* Good, because it matches the spec exactly.
* Bad, because it says nothing of what the server does, and leaves out endpoints of the host.

### Writing the whole document from the emitter

* Bad, because it repeats `@typespec/openapi3`.

## More Information

[Issue 28](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/28) set the setup and the test. The agent proposed the rest. The owner accepted it on 2026-11-28.
