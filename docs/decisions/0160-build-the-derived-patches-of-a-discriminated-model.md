---
status: accepted
date: 2026-12-06
decision-makers: Brian Sheridan
---

# Build the derived patches of a discriminated model

## Context and Problem Statement

`MergePatchUpdate<Pet>` of a `@discriminator` model describes only `Pet`: TypeSpec leaves `Dog` and `Cat` as they were, with `Pet` as their base, so their properties and those of the base cannot be absent, set or cleared. The emitter reported a discriminated model, or one deriving from another, in a merge-patch body as an error ([issue 93](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/93)). How is a discriminated model patched?

The other half of the issue, a union of models without a discriminator, whose properties are all optional in a patch, is generated since [0159](0159-read-unions-by-the-kind-of-value-and-structure.md): its cases are tried in turn, most properties first.

## Considered Options

* Declare each model deriving from the patched base again, as a patch of its own
* Keep refusing a discriminated model in a patch and record why

## Decision Outcome

Chosen option: "Declare each model deriving from the patched base again, as a patch of its own", because the wire format of a patch of a hierarchy is clear and the other options leave a documented shape unusable.

* The patch of the base keeps its place as the root. Each model deriving from it, at any depth, is copied as `DogMergePatchUpdate`, named after its own name and the root's patch suffix, with the patch of its base as its base.
* A property that is not visible on update, such as a read-only one, is left out, as TypeSpec leaves it out of the base.
* Its own properties are optional and each is `Optional<T>`, or `OptionalNullable<T>` where the property was optional, as TypeSpec patches a model. The discriminator property keeps its literal, which names the case.
* A property of a derived model that holds a model, or a union of models, is refused, because the model it holds would have to be patched in place of the one used elsewhere. Lists and dictionaries are replaced whole, so they are not.
* A derived model that appears in a patch as a case of a `@discriminated` union, or by another way than through its base, is still refused as a derived model, as TypeSpec patches it with its base unpatched.

### Consequences

* Good, because a body of `MergePatchUpdate<Pet>`, or a model holding a `Pet` in one, reads as the `DogMergePatchUpdate` or `CatMergePatchUpdate` its `kind` names.
* Bad, because the models themselves are still generated for any other use, so a hierarchy has two sets of records.
* Bad, because a list of the discriminated base inside a patch is replaced whole through a copy that has no derived models, which cannot be read. This was so before, and is tracked in [issue 297](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/297).
* Bad, because a model-typed property of a derived model cannot be patched yet.

### Confirmation

`test/model.test.ts`, and the discriminated patch of `samples/models` read by `test/dotnet/models.Tests`.

## Pros and Cons of the Options

### Declare each model deriving from the patched base again

* Good, because it follows what TypeSpec says of the base.
* Bad, because the copy is made by the emitter, not by TypeSpec.

### Keep refusing

* Good, because nothing is generated that could differ from TypeSpec.
* Bad, because a hierarchy cannot be patched at all.
