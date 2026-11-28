---
status: accepted
date: 2026-11-27
decision-makers: Claude (agent)
---

# Pin Alloy to the version the emitter framework supports

## Context and Problem Statement

On 2026-11-27 the newest Alloy packages are 0.26.0, but the newest `@typespec/emitter-framework`, 0.22.0, declares peer dependencies on Alloy `^0.25.0`. Two copies of `@alloy-js/core` in one process break rendering. Which versions should the emitter use?

## Considered Options

* Pin Alloy 0.25.0 exactly
* Use Alloy 0.26.0 and override the peer dependency
* Drop the emitter framework and use Alloy 0.26.0

## Decision Outcome

Chosen option: "Pin Alloy 0.25.0 exactly", because it is the combination the emitter framework declares as supported.

### Consequences

* Good, because installs are consistent and have one `@alloy-js/core`.
* Bad, because Alloy fixes newer than 0.25.0 are unavailable until the framework moves.
* Bad, because `@alloy-js/python` and `@alloy-js/typescript` are installed although unused, as the framework requires them as peers.

### Confirmation

`npm run check:deps` fails unless the lockfile holds exactly one `@alloy-js/core`.

## Pros and Cons of the Options

### Pin Alloy 0.25.0 exactly

* Good, because it satisfies the declared peer ranges.
* Bad, because it is one minor version behind.

### Use Alloy 0.26.0 and override the peer dependency

* Good, because it is the newest release.
* Bad, because the combination is not declared as supported, and an override does not carry to users who install the package.

### Drop the emitter framework and use Alloy 0.26.0

* Good, because there is one less constraint.
* Bad, because it contradicts [0005](0005-build-a-new-emitter.md), and the framework's helpers would have to be written here.

## More Information

TypeScript is held at 6.0, the line the emitter framework builds with, although 7.0 is available. Revisit both when a new framework release appears.
