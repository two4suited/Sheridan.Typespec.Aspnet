---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Read lists and describe patches of a discriminated model

## Context and Problem Statement

[Issue 297](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/297), found in the review of [ADR 0160](0160-build-the-derived-patches-of-a-discriminated-model.md), lists three faults of a merge patch that holds a `@discriminator` model:

1. A list of the model, as in `Kennel { pets?: Pet[] }`, cannot be read. TypeSpec replaces a list whole, with a copy of the base named `PetMergePatchUpdateReplaceOnly` that has no models deriving from it, so the generated record is abstract and has no derived types.
2. A patch property that holds the model is described in the served OpenAPI document with `anyOf` and no discriminator, as the transformer copied the cases of the schema it wraps and not its discriminator.
3. What a property says of its value, such as `minimum: 1`, was written on the shared `OptionalNullableOfint` schema, so every property of that type showed it, or none did, by which was used first.

## Considered Options

* Fix all three
* Fix the first two and record the third as a limit of ASP.NET Core
* Record all three as limits

## Decision Outcome

Chosen option: "Fix all three", because each has a small fix.

1. Each model deriving from the base is copied for the list, as `DogMergePatchUpdateReplaceOnly` with the replace-only base as its base. It is not a patch, so it has the properties a create shows, as TypeSpec's own copy does, and a body needs what a create needs. A derived model that holds a model or a union of models would hold it as a response does, where TypeSpec copies what the base holds for a create, so it is reported as `unsupported-type`, as is a list of a derived model rather than of the base.
2. The transformer copies the discriminator, with the other parts of the schema it wraps.
3. A merge-patch property that holds a plain value, a list or a dictionary has no component of its own, so the constraints of a property stay with it. A property that holds a model, an enum or a union keeps its component, which its cases refer to.

The spec's own document, from `@typespec/openapi3`, names the base of such a hierarchy only. The served document lists each case, so it differs in one more way, recorded with the ones of [ADR 0166](0166-keep-the-structural-differences-of-the-served-openapi-document.md).

### Consequences

* Bad, because a derived model in a list cannot hold a model or a union of models yet.
* Good, because a list of a discriminated model in a patch is read, and the document says how its models are told apart.
* Good, because a constraint belongs to the property that declares it.
* Bad, because the served document inlines a plain patch property, where it used to refer to a component named `OptionalNullableOf...`, which a client generated from the document may have named. That is a change to the document, which the [compatibility policy](https://github.com/two4suited/Sheridan.Typespec.Aspnet/blob/main/website/src/content/docs/compatibility.md) allows.
