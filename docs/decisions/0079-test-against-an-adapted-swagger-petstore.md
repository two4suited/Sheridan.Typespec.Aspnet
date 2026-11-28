---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Test against a hand-adapted copy of the Swagger Petstore

## Context and Problem Statement

The owner asked for a Petstore spec in the repository to test with. Converted with `tsp-openapi3`, the [Swagger Petstore](https://petstore3.swagger.io/) uses two things the emitter rejects: request bodies with several content types, and error responses written as `@body body: void`. Every folder in `samples/` must compile in CI. What goes in the repository?

## Considered Options

* A hand-adapted copy of the current conversion, as a sample
* The unchanged conversion, outside `samples/`
* Changing the emitter first, so the unchanged conversion compiles
* TypeSpec's own Petstore samples

## Decision Outcome

Chosen option: "A hand-adapted copy of the current conversion, as a sample", because CI then builds and starts it now. The changes are listed at the top of the file.

### Consequences

* Good, because CI covers a spec this project did not write.
* Bad, because request bodies in form data and XML are not tested ([issue 123](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/123)), and neither is `@body body: void` ([issue 124](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/124)).
* Bad, because XML responses are not tested, as each is sent as its first content type.
* Bad, because converting again means making the same changes by hand.
* Neutral, because the converter left out the security schemes, so authentication is not tested.

### Confirmation

`npm run compile:samples` emits `samples/petstore`, and builds and starts its host.

## Pros and Cons of the Options

### The unchanged conversion, outside `samples/`

* Good, because it matches the source.
* Bad, because nothing compiles it, and it does not compile.

### Changing the emitter first

* Good, because the sample stays as converted.
* Bad, because each rejected feature needs its own design.

### TypeSpec's own Petstore samples

* Good, because they are maintained with TypeSpec.
* Bad, because the converted copy there is older, and the others are not the API the owner asked for.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
