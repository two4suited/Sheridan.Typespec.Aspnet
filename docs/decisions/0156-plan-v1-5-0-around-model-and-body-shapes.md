---
status: proposed
date: 2026-12-06
decision-makers: Brian Sheridan
---

# Plan v1.5.0 around model and body shapes

## Context and Problem Statement

Every issue planned for `v1.4.0` is closed. Four open issues carry the `v1.5.0` label ("harder model and body shapes"): [240](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/240) (remaining inheritance shapes), [241](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/241) (unions that cannot be told apart or mix kinds of value), [93](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/93) (unions and discriminated models in merge patches) and [254](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/254) (XML and form bodies). In what order are they done?

## Considered Options

* 240, 241, 93, then 254
* 254 first, as the largest self-contained piece
* In issue number order, 93, 240, 241, 254

## Decision Outcome

Chosen option: "240, 241, 93, then 254", because each step settles a design the next one needs.

* 240 is small and shows how discriminated models are emitted when they nest or extend a union.
* 241 sets how unions that cannot be told apart, or mix kinds of value, are generated. 93 needs both: a merge patch makes every property optional, which is the same problem as a union that cannot be told apart.
* 254 asks the same question about unions in XML and form bodies, so it comes after the design of 241.

Each issue allows "generated, or the reason it cannot is recorded". Each starts by sorting its cases into those that can be generated and those that cannot, and each case that cannot is recorded in its own ADR and in the documentation.

### Consequences

* Good, because later issues reuse the union design instead of reworking it.
* Good, because the smallest issue lands first.
* Bad, because 254 waits, though it does not depend on the others for most of its decorators.
* Neutral, because the order can change if a spike shows a dependency this record missed. A new record then supersedes this one.

### Confirmation

Checked in review: each pull request closes one of the issues, in this order unless a record says otherwise.

## Pros and Cons of the Options

### 240, 241, 93, then 254

* Good, because it follows the dependencies.
* Bad, because the largest union work comes second.

### 254 first

* Good, because it does not depend on the union work for the XML decorators.
* Bad, because its union cases would be designed before 241 and probably redone.

### In issue number order

* Good, because it needs no planning.
* Bad, because 93 comes before the designs it needs.
