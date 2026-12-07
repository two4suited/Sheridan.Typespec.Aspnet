---
status: accepted
date: 2026-12-06
decision-makers: Brian Sheridan
---

# Read unions by the kind of value and by structure

## Context and Problem Statement

Issue 241: unions were refused when they mixed literals with other types (`"a" | 2 | 3.3 | true`, `Cat | "a" | int32 | boolean`), held float literals (`1.25 | 2.375`), had a whole and a fractional number case (`string | float32 | int32` in one version), or held models with no property of their own (`WidgetData2 | WidgetData1`). How is each generated and read?

## Considered Options

* Treat a literal as a case of its type; tell numbers apart by whether they are whole; tell models apart by shape
* Keep refusing each, and record the reasons
* Generate a type per literal

## Decision Outcome

Chosen option: "Treat a literal as a case of its type...", because it generates every case of the five specs and round trips them.

* A literal case becomes a case of the type it is a value of: text, `bool`, `long` for a whole number and `double` for any other. Several of one type are one case, so `1.25 | 2.375` is a `double`, and a literal beside its own type is that type.
* A union may hold one whole-number case and one fractional case (`float`, `double` or `decimal`). The classifier reads a number that is whole and fits the whole case's type as that case, and any other as the fractional one.
* Models that no required property of their own tells apart, or all of them when one takes additional properties, are told apart by their shape. The classifier takes the first that has every property it requires and, unless it takes additional properties or heads a `@discriminator` hierarchy, none it does not declare. Those with more properties come first. A model with a property of its own is still recognized by it, before these, unless a model takes additional properties. Nothing is deserialized to decide: reading each case to see whether it fits made the time double with each level of a union that holds itself.

### Consequences

* Good, because 204 of the 208 scenarios of the five specs pass in both styles. The four others are `getDefault` of an optional literal property, which is preset and so written; they are listed as a difference kept.
* Bad, because the literal is not checked: `"a" | "b" | 2` reads `"c"` as text. An enum of such literals is still one.
* Bad, because models of the same shape are not told apart: the first that fits is taken, and a payload that fits no model is refused. A discriminator avoids this.
* Bad, because a `double` case holding a whole value, such as `2.0`, is written as `2` and read back as the whole case.

### Confirmation

`test/models-render.test.ts` covers the generated code, and `npm run conformance:serve` the five specs.

## Pros and Cons of the Options

### Treat a literal as a case of its type; tell numbers apart by whether they are whole; tell models apart by shape

* Good, because it uses the existing C# unions.
* Bad, because of the consequences above.

### Try each model by reading it

* Good, because it finds the first that reads.
* Bad, because a union that holds itself takes time that doubles with each level, so a small request can occupy the server.

### Keep refusing each, and record the reasons

* Good, because nothing is read wrongly.
* Bad, because ordinary specs such as `1.25 | 2.375` cannot be generated.

### Generate a type per literal

* Good, because the literal is checked.
* Bad, because it is a type, a converter and a name for every literal, for little gain.
