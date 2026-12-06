---
status: accepted
date: 2026-12-05
decision-makers: Brian Sheridan
---

# Refuse null list items and dictionary values with validation

## Context and Problem Statement

A generated server accepted `null` as a list item or dictionary value where the spec allows none, such as in `string[]`, as .NET does when reading JSON ([issue 275](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/275)). A service could receive a `null` its types say cannot be there. Is such a request refused, and how?

## Considered Options

* Refuse it with an attribute on what holds the values, as held constraints are checked
* Refuse it with converters while the JSON is read
* Keep accepting it

## Decision Outcome

Chosen option: "Refuse it with an attribute", because the error then joins the one problem that lists what a request breaks, with its place, in both styles ([0141](0141-check-held-constraints-with-attributes.md)).

* A generated `NoNulls` attribute names each depth at which the spec allows no `null` and C# could hold one: for text, `bytes`, `url`, models, lists, dictionaries and C# unions. JSON already refuses it for other types.
* Where one case of a union allows `null` at a depth and another does not, that depth is not checked.
* A `null` that additional properties hold directly is refused as the JSON is read, as before, with no errors listed. Deeper ones are listed by the attribute.
* In a merge patch, a `null` value of a dictionary is accepted unless the dictionary is within a list, as it removes the value ([RFC 7396](https://www.rfc-editor.org/rfc/rfc7396)), though TypeSpec's types do not mark it nullable. A list is sent whole, so its items are checked.
* Route, query, header and cookie parameters are given no attribute, as they cannot carry `null`.

### Consequences

* Good, because a service gets only values its types allow.
* Bad, because a client that sent such a `null` now gets `400`. Under [0124](0124-promise-compatibility-from-1-0.md) it is a fix of behaviour that contradicted the spec, listed as breaking.
* Bad, because many more properties of lists and dictionaries carry an attribute.
* Bad, because what a type holding itself holds again, and a depth that cases of a union disagree on, stay unchecked, without a warning.

### Confirmation

`test/held-constraints.test.ts` covers where the attribute is written. `test/dotnet/validation.Tests` sends such bodies in both styles.

## Pros and Cons of the Options

### Converters while reading

* Good, because no value would be held at all.
* Bad, because only the first such `null` is found, without the place the other errors are listed with, and every collection would need a converter.

### Keep accepting it

* Good, because no client changes.
* Bad, because the generated types would go on promising what the server does not keep.

## More Information

The owner chose to refuse these requests on 2026-12-05 and, after the review, to keep accepting the `null` that removes a value in a merge patch. The agent chose how.
