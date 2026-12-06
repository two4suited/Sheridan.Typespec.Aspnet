---
status: superseded by [0147](0147-plan-releases-with-version-labels.md)
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Release each milestone as a minor version

## Context and Problem Statement

[0035](0035-version-releases-semantically.md) set semantic versions, and every release so far was an alpha of 0.1.0. How do versions follow the plan?

## Considered Options

* A minor version per milestone, with alphas in between
* A minor version per release
* A minor version per milestone, with nothing in between

## Decision Outcome

Chosen option: "A minor version per milestone, with alphas in between", because it ties versions to the plan and keeps early feedback.

### Consequences

* Neutral, because versions stay semantic with `vX.Y.Z` tags; the last number is for fixes.
* Neutral, because M0 is `v0.0.1`, M1 to M6 are `v0.1.0` to `v0.6.0`, and M7 is `v1.0.0`.
* Bad, because before 1.0 the middle number no longer signals a breaking change by itself; the notes do.

### Confirmation

The release workflow rejects tags that are not semantic versions; which version a milestone gets is checked in review. Added by [issue 95](https://github.com/two4suited/openapi.gen.serverside/issues/95).

## Pros and Cons of the Options

### A minor version per milestone, with alphas in between

* Good, because a version says which milestone it contains.
* Good, because progress can still be tried during a milestone.
* Bad, because old alpha releases are removed after each milestone.

### A minor version per release

* Good, because every release is final.
* Bad, because versions say nothing about the plan.

### A minor version per milestone, with nothing in between

* Good, because it is simple.
* Bad, because changes cannot be tried until a milestone ends.

## More Information

The owner chose this on 2026-11-28, including rolling the earlier alphas into `v0.0.1` and `v0.1.0` and deleting their GitHub releases but keeping the tags.
