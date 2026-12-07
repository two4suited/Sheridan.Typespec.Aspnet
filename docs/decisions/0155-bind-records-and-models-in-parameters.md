---
status: accepted
date: 2026-12-07
decision-makers: Brian Sheridan
---

# Bind records and models in parameters

## Context and Problem Statement

A parameter typed as a record (`Record<int32>`) or a model was refused as `unsupported-type` ([issue 287](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/287)), in the path with each RFC 6570 expansion and in the query. The `routes` conformance spec could not be generated. How are such values bound?

## Considered Options

* Keep refusing them
* Read the pairs of names and values from the text, and build the value in generated code
* Read them as JSON

## Decision Outcome

Chosen option: "Read the pairs of names and values from the text, and build the value in generated code", because the text is pairs, not JSON, and the generated code knows each property's type.

* Not exploded, a value is written as pairs separated by commas: `a,1,b,2`, in a simple, label, path or query expansion. A matrix writes it as `;param=a,1,b,2`, as the HTTP specs mock server does.
* Exploded, each pair is `name=value`, and the pairs are separated as the style says: `,` for simple, `.` for label, `/` for path and `;` for matrix (`;a=1;b=2`, with no name of its own). In the query each name that is sent is a pair, as in `?a=1&b=2`.
* A record is a `Dictionary<string, T>` whose values are read as any parameter is. A model is built with an object initializer from the properties it is sent: a missing required property is a 400, and a missing optional one is `null`.
* A name sent twice, an odd number of items, a value that cannot be read, or a value of an exploded query name sent twice is a 400.
* An exploded query record leaves out the query names that other parameters of the operation read, and those the URI template writes itself, as in `?fixed=true{&param*}`.
* An exploded path-style value (`{/x*}`) of a list, record or model is routed with a catch-all `{**x}`, so each part can be a segment. A list of that kind is split at `/`, as it was split at commas before.
* A record or model in a header or cookie, a model that extends another, has additional properties, has a property with a default or is not text, number or enum, a record of lists and a default value of a record parameter are refused as `unsupported-type`.
* The OpenAPI document describes them as the rest of the document does; the style `path` is not in OpenAPI 3, so the spec's own document does not describe it either.

### Consequences

* Good, because the `routes` spec generates and passes 50 of 50 scenarios in both styles.
* Bad, because a name or value that holds the separator, such as a `,` in a record's name, is read as two parts, as a list item is.
* Bad, because an exploded query record cannot tell a name that no one declared from one it should hold, so an unexpected name that is not a number makes a `Record<int32>` a 400.

## Pros and Cons of the Options

### Keep refusing them

* Good, because nothing is read wrongly.
* Bad, because the `routes` spec cannot be generated.

### Read the pairs of names and values from the text, and build the value in generated code

* Good, because each property is read as a parameter is, with its encoding.
* Bad, because the model must be simple.

### Read them as JSON

* Good, because converters and nesting would apply.
* Bad, because the text is not JSON, and the types of its values are not known to guess a quote.
