---
status: accepted
date: 2026-11-30
decision-makers: Brian Sheridan
---

# Check held constraints with attributes on what holds the values

## Context and Problem Statement

Constraints on list items, dictionary values, union cases and additional properties were only warned about ([ADR 0056](0056-warn-about-constraints-on-held-values.md), [issue 243](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/243)). ASP.NET Core's validation checks the attributes of a parameter or property, and goes into models, lists and C# unions. It does not go into a dictionary, or into a list that is directly in another, and it skips a property JSON ignores. An attribute gets one error, under the name of what carries it. How are the held values checked, and how is an error named?

## Considered Options

* Attributes on the property or parameter that holds the values, whose message says where they are
* Generated code that walks each request after ASP.NET Core, and adds an error for each place
* A generated validator in place of ASP.NET Core's

## Decision Outcome

Chosen option: "Attributes on the property or parameter that holds the values", because validation stays the framework's ([ADR 0129](0129-run-hand-checks-in-aspnet-validation.md)): the errors join its one problem in both styles, and `Validator.TryValidateObject` sees them too.

* A constraint attribute has a `Depth`: how many lists and dictionaries lie between the property and the values it judges. In a union, it judges only values of its kind and, for numbers, of its C# type.
* An error is listed under the property or parameter, and its message ends with the places, as in `The Tags field has the wrong length. At: Tags[1].` One message names at most ten places.
* `ModelsWithin` is carried by what holds models in a dictionary or in a list of lists. It checks every attribute of those models, and lists their messages and places under its own property.
* A list a handler declares holds the text as it was sent, so its attributes split that and read the numbers.
* ASP.NET Core does not check `AdditionalProperties`, which JSON ignores. A generated interface, named after the model, declares it again with its attributes.
* `constraint-not-checked` remains for what no attribute can check: a constraint on a kind of value it cannot judge, a pattern .NET cannot run, item counts in a union with several cases that are lists, and what a type holding itself holds again.

### Consequences

* Good, because every constraint of the spec on a held value is now checked, in JSON, form and XML bodies and in parameters.
* Good, because there is no second validator to keep in step with the first.
* Bad, because the change is breaking for a client that sent values the spec forbids. Under [ADR 0124](0124-promise-compatibility-from-1-0.md) it is a fix of behaviour that contradicted the spec, so it does not need a major version.
* Bad, because an error of a held value is not listed under its own path, as an error of a model in a list is. Changing the names later would change what clients read.
* Bad, because `ModelsWithin` reads the models with reflection.
  It reads the properties and attributes of each type once.
* Bad, because a generated project gains public types that are of no use to its developer: the interfaces of additional properties.
* Bad, because the served document does not describe the constraints of held values.
* A default value of a list is still checked only in the handler, as before.

This replaces ADR 0056, and the consequence of ADR 0129 that constraints of models held in a dictionary or union are warned about. The decision of ADR 0129 stands.

### Confirmation

`test/held-constraints.test.ts` covers the attributes and warnings. `test/dotnet/validation.Tests` sends broken values of each kind in both styles and compares the problems.

## Pros and Cons of the Options

### Walk each request after ASP.NET Core

* Good, because each value would have an error under its own path.
* Bad, because it has to follow every shape of a request, and agree with the framework on which values are already judged.
* Bad, because it is hooked in through a resolver for every parameter, and `Validator` would not see it.

### A generated validator

* Good, because it could name errors as it likes.
* Bad, because it replaces what ASP.NET Core does.

## More Information

Proposed by the agent for [issue 243](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/243). The owner accepted it on 2026-11-30, with errors listed under the property and their places in the message.
