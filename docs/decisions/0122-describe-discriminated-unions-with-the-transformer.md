---
status: proposed
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Describe `@discriminated` unions with the generated transformer

## Context and Problem Statement

A `@discriminated` union has a generated converter, so ASP.NET Core serves it as an empty schema and leaves out the models only its cases use ([issue 183](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/183)). `@typespec/openapi3` writes `oneOf` with a discriminator and mapping. How does the served document come to say the same?

## Considered Options

* List the cases in the schema transformer and let ASP.NET Core make the components
* Add the components of the cases from the transformer
* Write every schema of a union in a document transformer

## Decision Outcome

Chosen option: "List the cases in the schema transformer", because ASP.NET Core then refers to nested types, derived models and unions that hold themselves as it does everywhere else.

* The generated schema transformer sets `oneOf` to a schema for each case, built by ASP.NET Core. A case in an envelope is an object of the discriminator and the value, named for a component after the union and the case, as `@typespec/openapi3` names it. A name a type has takes a number.
* Each union is described once for a document, and the description is used wherever it is met. It stops where a union is met again while it is being described. Described anew each time, nine unions that hold one another took 100 seconds.
* A document transformer adds the discriminator and its mapping once the components exist. It adds none where the choices of a component are not those the mapping names: for unions of one name in two namespaces, which share a component, or a host that names components itself.
* Component names are chosen apart in each version's document. The cases of a copy made for a request or a merge patch are named after the copy, as `PetUpdateCat`, where `@typespec/openapi3` writes `PetCatUpdate`.
* `recursive-union` no longer follows a cycle through a `@discriminated` union, which ends.

### Consequences

* Good, because the served document has the shapes of the spec's.
* Bad, because naming the component relies on the `x-schema-id` metadata ASP.NET Core writes on its schemas, which a new version could change. The test of the `openapi` sample would show it.

### Confirmation

`test/dotnet/openapi.Tests` compares the shapes, discriminators and mappings with `@typespec/openapi3`.

## Pros and Cons of the Options

### Add the components of the cases from the transformer

* Good, because it uses only public methods.
* Bad, because schemas added this way are not processed: nested unions were left empty, and a `@discriminator` model referred to components that did not exist.

### Write every schema of a union in a document transformer

* Good, because it runs once, after every component exists.
* Bad, because the same processing is missing for the schemas of the cases.

## More Information

Proposed by the agent. Extends [ADR 0121](0121-refuse-a-union-that-holds-itself-when-documented.md).
