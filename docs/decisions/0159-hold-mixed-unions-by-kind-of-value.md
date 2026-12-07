---
status: accepted
date: 2026-12-06
decision-makers: Brian Sheridan
---

# Hold the values of mixed unions by their kind of value

## Context and Problem Statement

Five conformance specs could not be generated: `type/union`, `type/property/value-types`, `type/property/optionality`, `type/property/additional-properties` and `versioning/removed` ([issue 241](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/241)). The emitter refused:

* a union of numbers with fractions, such as `1.1 | 2.2 | 3.3`, which no C# `enum` can hold,
* a union mixing literals with other kinds of value, such as `"a" | 2 | 3.3 | true` and `Cat | "a" | int32 | boolean`,
* a union of a whole number and a fraction, such as `string | float32 | (scalar extends int32)`, as its cases "look the same in JSON",
* a union of models of which none has a required property of its own, such as `WidgetData2 | WidgetData1`, which differ by an optional `end` or not at all.

In `type/property/optionality` the optional properties of one value, such as `property?: "hello"`, were also written when nothing set them, though the scenario expects them left out.

## Considered Options

* Generate each, with the limits below
* Keep refusing them and record the reasons

## Decision Outcome

Chosen option: "Generate each, with the limits below", because each is one JSON value that a C# union, or a small type, can read and write exactly.

* A set of numbers with a fraction is a record struct of a `double` with the values as members, written and read by a converter that refuses others, as a closed enum does.
* A literal in a union that mixes kinds of value is held as its kind of value: a `string`, `long`, `double` or `bool` case. Cases of one C# type are one case. The value of the literal is not checked, so `"a" | 2 | 3.3 | true` holds any string, whole number, number or boolean.
* Two number cases, one of whole numbers and one of numbers with fractions, are told apart by whether the number is whole.
* An object with no property of its own is the case taken when no other is recognized. An object whose only own properties are optional is recognized by one of them being there, so such a union needs one case with no property of its own. Objects that still cannot be told apart are refused, as before.
* An optional property whose type is one literal is left out until set. The literal is its only allowed value, not its default.

### Consequences

* Good, because all five specs generate and round trip.
* Good, because `type/property/optionality` no longer writes values nothing set.
* Bad, because a mixed union takes values its literals did not name. A spec that needs the exact values has to use an enum.
* Bad, because `2.0` is written as `2` by .NET, so a number held as `double` can come back as the whole-number case.
* Neutral, because an optional literal property is now `null` where it was the literal. A caller that needs the literal sets it.

### Confirmation

`test/models-render.test.ts` and the five specs in `npm run conformance:serve`.

## Pros and Cons of the Options

### Generate each, with the limits above

* Good, because the specs are valid TypeSpec of the kind this emitter is for.
* Bad, because a literal in a mixed union is not checked.

### Keep refusing them

* Good, because nothing is generated that accepts more than the spec says.
* Bad, because the service cannot be generated for these specs at all.
