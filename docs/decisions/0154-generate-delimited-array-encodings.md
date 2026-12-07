---
status: accepted
date: 2026-12-06
decision-makers: Brian Sheridan
---

# Generate delimited array encodings

## Context and Problem Statement

`@encode(ArrayEncoding.x)` writes a list as one string whose items are joined by a comma, space, pipe or newline. Query parameters and header values were refused as `unsupported-type` for pipe and space, and model properties as `unsupported-encoding` for all four ([issue 237](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/237)). How are such lists read and written?

## Considered Options

* Keep refusing them
* Split parameters at the delimiter, and write properties with a generic converter
* Generate a converter for each model property

## Decision Outcome

Chosen option: "Split parameters at the delimiter, and write properties with a generic converter", because binding already splits a list from one value, and one converter serves every property.

* A query, header, cookie or path parameter with a delimited encoding is split at its delimiter. A comma is what it was split at already. Its items are read as the item type alone, the encoding says only how the list is joined. A list that is exploded in the query is sent as repeated values, so the encoding does not apply. An exploded label or matrix list in a path keeps its RFC 6570 separator (`.` or `;name=`), and the encoding does not apply to it either.
* Header items are trimmed, as those of a comma list are, so `x-pipes: p | q` is `p` and `q`. Only the items are trimmed, so a delimiter of white space still splits.
* A model property is written as one JSON string by `DelimitedArrayConverter` (or `DelimitedEnumerableConverter` for the `enumerable` collection type), which takes the delimiter as a type argument. An empty string is an empty list. A list sent as an array, or an item holding another type, is a 400.
* Items that read and write as JSON text are supported: strings, string-valued enums and unions of strings (an open set of strings too). Numeric enums, unions of models, nullable items such as `(string | null)[]`, and other items are refused as `unsupported-encoding` rather than written in a way that cannot be read back.
* A newline cannot be written in a header, so a newline-delimited list in a header is refused as `unsupported-type`.
* The item count of `minItems` and `maxItems` counts the delimiter that the parameter uses. An exploded label or matrix list is counted once its items are read.
* In the OpenAPI document a space or pipe delimited query parameter has `style` `spaceDelimited` or `pipeDelimited`, and a property is a string with `format` `ArrayEncoding.x`, as the spec's own emitter writes it. The other delimiters have no style, and are written as a comma is.

### Consequences

* Good, because `encode/array` and `parameters/collection-format` generate and pass in both styles.
* Bad, because an item holding its own delimiter is read as two items, as the spec says that the protocol must encode it, which these do not.
* Bad, because delimited lists of numbers or dates are still refused for properties.

## Pros and Cons of the Options

### Keep refusing them

* Good, because nothing is written that could be read wrongly.
* Bad, because two specs of the HTTP library cannot be generated.

### Split parameters at the delimiter, and write properties with a generic converter

* Good, because both places are covered with little code.
* Bad, because the items a converter can read are limited to text.

### Generate a converter for each model property

* Good, because any item type could be read.
* Bad, because it writes much code for what a type argument says.
