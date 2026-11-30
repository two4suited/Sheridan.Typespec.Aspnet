---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Hold encoded bodies in a type that names the converter

## Context and Problem Statement

A body that is not a model, such as a list of durations, has no property to carry a converter. It was sent as the generated JSON settings write it ([ADR 0115](0115-convert-durations-and-dates-in-the-json-settings.md)), whatever its `@encode` said ([issue 242](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/242)). How does one body get the converter of its own encoding?

## Considered Options

* Bind and send such a body as a generated generic type that names the converter
* Bind the body as raw JSON and convert it in each handler, with options of its own
* Keep warning, and ask for the values to be put in a model

## Decision Outcome

Chosen option: "a generated generic type", because both styles bind, send and describe it with the code they have, and only the handlers see it.

* `Serialization.EncodedBody<T, TConverter, TWire>` reads and writes `T` with the generated settings and `TConverter` first. Services receive and return `T`.
* It is used only where the encoding differs from what the settings write: RFC 3339, ISO 8601 and Base64 bodies are generated as before.
* `TWire` is read only by the OpenAPI transformer, which describes the type inline, with the type and format `@typespec/openapi3` gives the encoding.
* A body of base64url bytes uses it too, in place of text decoded by its handler. This also applies the encoding to such a body sent as a form or XML.
* A `text/plain` body is read and written as parameters and headers are.
* Constraints of a body bound this way stay on its parameter, and look at the value it holds, so that ASP.NET Core's validation checks them with the others ([ADR 0129](0129-run-hand-checks-in-aspnet-validation.md)).
* An encoding that cannot be generated is still the warning `body-encoding-not-applied`, not the error a property gets, so that a spec that compiled still does.

### Consequences

* Good, because the wire follows the spec, wherever the encoding is written.
* Bad, because the change is breaking for a client that relied on the earlier formats. Under [ADR 0124](0124-promise-compatibility-from-1-0.md) it is a fix of behaviour that contradicted the spec, so it does not need a major version.
* Bad, because the signatures of such handlers hold the generated type. Handlers are not covered by the compatibility policy.
* Bad, because converters the host adds do not reach these values.
* Bad, because the served document differs from `@typespec/openapi3`, which leaves out an encoding written on the `@body` property.
* A union of several scalars in such a body gets no converter: it is refused with the `unsupported-type` error, as before.

This replaces the consequence of ADR 0115 that another `@encode` is not applied to a whole body. Its decision stands.

### Confirmation

`test/encoded-bodies.test.ts`, `test/dotnet/scalars.Tests` and `test/dotnet/openapi.Tests`, in both styles.

## Pros and Cons of the Options

### Convert raw JSON in each handler

* Good, because the handlers would declare no new type.
* Bad, because binding, results and the document of both styles would each need code for it.

### Keep warning

* Good, because nothing would change on the wire.
* Bad, because the server would keep contradicting the spec.

## More Information

Proposed by the agent for [issue 242](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/242). The owner accepted it on 2026-11-30.
