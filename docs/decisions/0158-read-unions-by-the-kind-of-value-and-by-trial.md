---
status: accepted
date: 2026-12-06
decision-makers: Brian Sheridan
---

# Read unions by the kind of value and by trial

## Context and Problem Statement

Issue 241: unions were refused when they mixed literals with other types (`"a" | 2 | 3.3 | true`, `Cat | "a" | int32 | boolean`), held float literals (`1.25 | 2.375`), had a whole and a fractional number case (`string | float32 | int32` in one version), or held models with no property of their own (`WidgetData2 | WidgetData1`). How is each generated and read?

## Considered Options

* Treat a literal as a case of its type; tell numbers apart by whether they are whole; try models in turn
* Keep refusing each, and record the reasons
* Generate a type per literal

## Decision Outcome

Chosen option: "Treat a literal as a case of its type...", because it generates every case of the five specs and round trips them.

* A literal case becomes a case of the type it is a value of: text, `bool`, `int` (or `long`) for a whole number and `double` for any other. Several of one type are one case, so `1.25 | 2.375` is a `double`, and a literal beside its own type is that type.
* A union may hold one whole-number case and one fractional case. The classifier reads a number that is whole and fits the whole case's type as that case, and any other as the fractional one.
* Models that no required property of their own tells apart, or any model that takes additional properties, are tried in turn as the value is read, the one with the most properties first, and the first that reads without a `JsonException` is taken. A model with such a property is still recognized by it, first.

### Consequences

* Good, because 204 of the 208 scenarios of the five specs pass in both styles. The four others are `getDefault` of an optional literal property, which is preset and so written; they are listed as a difference kept.
* Bad, because the literal is not checked: `"a" | "b" | 2` reads `"c"` as text. An enum of such literals is still one.
* Bad, because a model tried in turn may read what another was meant to, as one that ignores a property it does not declare. The order, most properties first, lessens this, and a discriminator avoids it.
* Bad, because a `double` case holding a whole value, such as `2.0`, is written as `2` and read back as the whole case.

### Confirmation

`test/models-render.test.ts` covers the generated code, and `npm run conformance:serve` the five specs.

## Pros and Cons of the Options

### Treat a literal as a case of its type; tell numbers apart by whether they are whole; try models in turn

* Good, because it uses the existing C# unions.
* Bad, because of the consequences above.

### Keep refusing each, and record the reasons

* Good, because nothing is read wrongly.
* Bad, because ordinary specs such as `1.25 | 2.375` cannot be generated.

### Generate a type per literal

* Good, because the literal is checked.
* Bad, because it is a type, a converter and a name for every literal, for little gain.
