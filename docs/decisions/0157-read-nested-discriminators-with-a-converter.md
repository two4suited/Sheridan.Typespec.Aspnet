---
status: accepted
date: 2026-12-06
decision-makers: Brian Sheridan
---

# Read nested discriminators with a converter

## Context and Problem Statement

A `@discriminator` model may derive from another one and declare a discriminator of its own, as `Shark` does under `Fish` in the `type/model/inheritance/nested-discriminator` conformance spec: `kind` tells `shark` from `salmon`, and `sharktype` tells `saw` from `goblin`. The emitter refused it ([issue 240](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/240)). `[JsonPolymorphic]` handles one level only: `Fish` cannot list the abstract `Shark`, and with `FallBackToNearestAncestor` a `Fish` holding a `SawShark` is written without `sharktype` and cannot be read back. How is such a hierarchy read and written?

The same issue covers `type/union/discriminated/extends`, whose only fault was that a model narrowing an enum property to a literal (`kind: "cat"` over `kind: PetKind`) got the C# type `string` instead of the enum's, so the override was refused.

## Considered Options

* A generated converter on each model that has nested discriminators
* `[JsonPolymorphic]` with every leaf listed on the root, writing one discriminator
* Keep refusing nested discriminators and record why

## Decision Outcome

Chosen option: "A generated converter on each model that has nested discriminators", because it is the only one that writes and reads every discriminator.

* Each discriminated model in a hierarchy with more than one discriminator gets a nested `DiscriminatorConverter`. It reads the discriminator from the JSON, picks the derived model whose own value it is, and deserializes that. Derived records do not inherit the converter, so the choice stops at a model with no discriminator of its own.
* Writing serializes the runtime type, so each model names its values as `[JsonPropertyName]` properties: the abstract one on the model that declares the discriminator, and an `override` with the value on each model that gives one. A leaf names only the value of the level it is the first to set.
* Hierarchies with one discriminator are unchanged, and stay on `[JsonPolymorphic]`.
* A literal narrowing a property of an enum or open set in a base model keeps the base's C# type, so that the override matches.

### Consequences

* Good, because both specs generate and round trip, as Spector checks.
* Good, because a property of type `Fish`, a list or a dictionary of them is read through the converter with no more code.
* Neutral, because `getMissingDiscriminator` and `getWrongDiscriminator` of `nested-discriminator` fail as those of `single-discriminator` do: they test what a client accepts, and a server answers `400`.
* Bad, because the converter buffers each object it reads, which `[JsonPolymorphic]` does not need to do.
* Bad, because a hierarchy gets two ways of reading, one for a single discriminator and one for several.

### Confirmation

`test/models-render.test.ts`, and the `nested-discriminator` and `discriminated/extends` scenarios in `test/conformance/expected.json`, run with `npm run conformance:serve`.

## Pros and Cons of the Options

### A generated converter on each model that has nested discriminators

* Good, because every level's discriminator is written and read.
* Bad, because it is more generated code.

### `[JsonPolymorphic]` with every leaf listed on the root

* Good, because it is the same attribute as for one level.
* Bad, because only one discriminator is written, so a `Shark` is read back without its `sharktype`.

### Keep refusing nested discriminators

* Good, because nothing is generated that could be wrong.
* Bad, because the spec is a valid model of the kind of API this emitter is for.
