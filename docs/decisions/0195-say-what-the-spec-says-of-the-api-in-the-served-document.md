---
status: accepted
date: 2026-12-24
decision-makers: Claude
---

# Say what the spec says of the API in the served document

## Context and Problem Statement

The served document took its title and version from ASP.NET Core and left out `@info`, `@externalDocs`, `@tagMetadata`, `@extension` and the titles of models ([issue 413](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/413)). It also called raw bytes sent as text Base64 ([issue 415](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/415)).

## Considered Options

* Write what the spec says, with the generated transformers
* Keep ASP.NET Core's values and list the difference

## Decision Outcome

Chosen option: "Write what the spec says", because a reader of the document or a client generated from it should see the API's own name and version.

* Where the spec gives no title or version, ASP.NET Core's values stay.
* A versioned service's document has the value of its version as `info.version`.
* A document that holds several services says nothing that belongs to one of them.
* A body of bytes sent as text with no `@encode` is `binary`. This differs from `@typespec/openapi3`, which writes `byte`, because the server reads and writes the bytes as they are.

### Consequences

* Good, because the document matches the spec's own.
* Bad, because a host that relied on the old title sees another one. A host can still change it with a document transformer of its own, added after the generated one.
