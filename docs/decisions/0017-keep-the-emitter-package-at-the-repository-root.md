---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Keep the emitter package at the repository root

## Context and Problem Statement

The repository will hold the emitter, samples, decision records and later a documentation site. Where does the emitter package live?

## Considered Options

* At the repository root
* In `packages/typespec-aspnet` within an npm workspace

## Decision Outcome

Chosen option: "At the repository root", because there is one package today and this matches a single-package emitter layout with the least setup.

### Consequences

* Good, because commands run from the root with no workspace configuration.
* Bad, because moving to a workspace later means moving files. The documentation site needs its own `package.json` in a subfolder, or that move.

### Confirmation

`package.json` at the root names `typespec-aspnet`.

## Pros and Cons of the Options

### At the repository root

* Good, because it is the simplest layout.
* Bad, because root files mix the package with repository concerns.

### In `packages/typespec-aspnet` within an npm workspace

* Good, because further packages fit naturally.
* Bad, because it adds setup before a second package exists.
* Bad, because `.gitignore` currently ignores `packages/*`, so that rule would have to change first or the package would be silently left out. Its `out/` rule would likewise hide any folder of that name.

## More Information

The agent proposed this decision and drafted the record. The owner accepted it on 2026-11-27.
