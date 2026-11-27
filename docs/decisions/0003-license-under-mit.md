---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# License the project under MIT

## Context and Problem Statement

The repository is private and had no license. A license is needed before the package is published. Which one should apply?

## Decision Drivers

* Simple for users of the emitter and of the code it generates
* Fits the TypeSpec ecosystem

## Considered Options

* MIT
* Apache-2.0
* Not open source for now

## Decision Outcome

Chosen option: "MIT", because it is the license TypeSpec uses and is the simplest for users.

### Consequences

* Good, because users face few obligations.
* Good, because the project claims no ownership of generated code, which belongs to the user. File headers are decided in #6.
* Bad, because MIT has no explicit patent grant.

### Confirmation

The `LICENSE` file at the repository root holds the MIT text. The `license` field in `package.json` must read `MIT` once the package exists (#2).

## Pros and Cons of the Options

### MIT

* Good, because it matches TypeSpec.
* Good, because it is short and widely understood.
* Bad, because it has no explicit patent grant.

### Apache-2.0

* Good, because it is permissive and includes an explicit patent grant.
* Bad, because it carries more notice requirements.

### Not open source for now

* Good, because the choice could wait until publishing.
* Bad, because others could not legally use the package until a license was chosen.
