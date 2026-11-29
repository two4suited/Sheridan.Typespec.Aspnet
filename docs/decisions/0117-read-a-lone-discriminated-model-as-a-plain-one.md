---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Generate a discriminated model that none derives from as a plain one

## Context and Problem Statement

A `@discriminator` model with no derived models was generated abstract, so a server could not read a body of it ([issue 170](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/170)). How is it generated?

## Considered Options

* As an ordinary record holding the discriminator, where the model declares or inherits it
* As a concrete record that stays polymorphic
* Report it as unsupported

## Decision Outcome

Chosen option: "As an ordinary record holding the discriminator", because with nothing to tell apart the property is just a value, which the service should receive.

* A template that extends the model is not a derived model.
* Where no property of the model or its bases is the discriminator, it stays abstract, as nothing could hold the value.
* Each version of a versioned service decides by its own models.

### Consequences

* Good, because such bodies are read and written, with their discriminator.
* Bad, because adding the first derived model turns the record abstract, which breaks code that creates it.

### Confirmation

`test/models-render.test.ts`, `test/dotnet/models.Tests` and the `single-discriminator` conformance scenarios.

## Pros and Cons of the Options

### As a concrete record that stays polymorphic

* Good, because the shape would not change when a model is added.
* Bad, because System.Text.Json does not give the discriminator's value to the record.

### Report it as unsupported

* Good, because nothing is guessed.
* Bad, because the HTTP specs expect it to work.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-29.
