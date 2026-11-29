---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Write the values of nested unions and enums in the union that holds them

## Context and Problem Statement

Azure Resource Manager specs build a provisioning state from another union of states, such as `union ProvisioningState { "Accepted", ResourceProvisioningState, string }`. The emitter refused it as a "union with this mix of values", while another emitter dropped the nested values ([microsoft/typespec issue 12367](https://github.com/microsoft/typespec/issues/12367), reproduced for [issue 50](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/50)). How is such a union generated?

## Considered Options

* Write every value in the outer union
* A C# union with the nested type as a case
* Keep refusing it

## Decision Outcome

Chosen option: "Write every value in the outer union", because on the wire it is one set of strings or numbers.

* Where a union of two or more cases holds another union or an enum, and the whole of it is either strings (literals and enum members, with or without `string`) or whole numbers, it is generated as if all were written in it: a closed `enum`, or an open record struct.
* Any other, such as numbers with `string`, or a union with an enum as its only case, is a C# union as before.
* A value written twice is kept once, under the first name.
* A union holding `null` below the top, a `@discriminated` union or anything else is treated as before.
* The nested type is still generated where something else uses it.

### Consequences

* Good, because every value the spec allows has a member.
* Bad, because the outer and nested types are unrelated in C#, so a value of one does not convert to the other by itself.

### Confirmation

`test/regressions.test.ts` and the `regressions` and `resource-manager` samples.

## Pros and Cons of the Options

### A C# union with the nested type as a case

* Good, because the nested type would be seen in the outer one.
* Bad, because the cases look the same in JSON, so a value could not be read.

### Keep refusing it

* Good, because nothing is added.
* Bad, because common specs could not be generated.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-29.
