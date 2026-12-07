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
* A name sent twice, an odd number of items, a value that cannot be read, or a value of an exploded query name sent twice is a 400. A matrix writes an entry with an empty value without the `=`, so `;a;b=2` is read as `a` empty and `b` as 2; the other styles need the `=`.
* A model property is read by its wire name, which is its JSON name after `@encodedName`, not its name in the spec.
* The names of an exploded query are matched ignoring case, as ASP.NET Core matches the names of the query it binds; a record's names keep the case that was sent, and `?a=1&A=2` is a name sent twice. The names of a path are not matched ignoring case.
* An exploded query record leaves out the query names that other parameters of the operation read, and those the URI template writes itself, as in `?fixed=true{&param*}`.
* An operation may have one exploded query record or model only: each would read every name of the query, so two are refused as `unsupported-type`.
* An exploded path-style value (`{/x*}`) of a list, record or model is routed with a catch-all `{**x}`, so each part can be a segment. A list of that kind is split at `/`, as it was split at commas before. A catch-all matches any route with at least as many segments as the part before it, so a route it hides, as `/a/{id}` is by `/a{/p*}`, is reported as `ambiguous-route`, or told apart as other routes sharing one are.
* The values of a record and the properties of a model are checked once it is built, as a list's items are: a record's values with the limits of their type (`@maxValue` on a scalar), and a model's properties with the same attributes that a body's model has. A broken limit is a 400.
* An exploded label record or model whose values can hold a `.` (`float32`, `float64`, `decimal`, dates, times and durations, unless encoded as an integer) is refused as `unsupported-type`, as a label list is, as each `.` would split it.
* A record or model in a header or cookie, a model that extends another, has additional properties, has a property with a default or is not text, number or enum, a record of lists and a default value of a record parameter are refused as `unsupported-type`.
* The OpenAPI document describes them with the style and explode of RFC 6570, as the spec's own document does: `form` with `explode` false for a query that is not exploded, and true for one that is, and `simple` with `explode` true for an exploded simple path. The style `path` is not in OpenAPI 3, so an exploded `{/x*}` is described as `simple` with `explode` true, as the spec's own document does, and the document is compared with it in the tests.

### Consequences

* Good, because the `routes` spec generates and passes 50 of 50 scenarios in both styles.
* Bad, because a name or value that holds the separator, such as a `,` in a record's name, is read as two parts, as a list item is.
* Bad, because an operation cannot have two exploded query records or models, nor can a catch-all of an exploded path-style value share its place with a route of the same shape.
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
