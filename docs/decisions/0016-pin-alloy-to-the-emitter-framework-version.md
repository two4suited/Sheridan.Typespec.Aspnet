---
status: superseded by 0047
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Hold Alloy to the version the emitter framework supports

## Context and Problem Statement

On 2026-11-27 the newest Alloy packages are 0.26.0, but the newest `@typespec/emitter-framework`, 0.22.0, declares peer dependencies on Alloy `^0.25.0`. Two copies of `@alloy-js/core` in one process break rendering. Which versions should the emitter use?

## Considered Options

* Hold Alloy to 0.25 with a patch range (`~0.25.0`)
* Pin Alloy 0.25.0 exactly
* Use Alloy 0.26.0 and override the peer dependency
* Drop the emitter framework and use Alloy 0.26.0

## Decision Outcome

Chosen option: "Hold Alloy to 0.25 with a patch range (`~0.25.0`)", because it stays within what the emitter framework declares as supported and lets npm share one copy with other packages. The lockfile fixes the versions contributors install.

### Consequences

* Good, because contributor installs are fixed by the lockfile, and consumers can deduplicate to one `@alloy-js/core`.
* Bad, because consumers may get a later 0.25 patch than the one tested here.
* Bad, because Alloy fixes newer than 0.25.0 are unavailable until the framework moves.
* Bad, because `@alloy-js/python` and `@alloy-js/typescript` are installed although unused, as the framework requires them as peers.

### Confirmation

`npm run check:deps` fails unless the lockfile holds exactly one `@alloy-js/core`.

## Pros and Cons of the Options

### Hold Alloy to 0.25 with a patch range (`~0.25.0`)

* Good, because it satisfies the declared peer ranges and allows deduplication.
* Bad, because it is one minor version behind.

### Pin Alloy 0.25.0 exactly

* Good, because everyone gets the tested version.
* Bad, because a project with another Alloy-based package on a later patch can end up with two copies of `@alloy-js/core`.

### Use Alloy 0.26.0 and override the peer dependency

* Good, because it is the newest release.
* Bad, because the combination is not declared as supported, and an override does not carry to users who install the package.

### Drop the emitter framework and use Alloy 0.26.0

* Good, because there is one less constraint.
* Bad, because it contradicts [0005](0005-build-a-new-emitter.md), and the framework's helpers would have to be written here.

## More Information

TypeScript is held at 6.0, the line the emitter framework builds with, although 7.0 is available. Revisit both when a new framework release appears.

The agent proposed this decision and drafted the record. The owner accepted it on 2026-11-27.
