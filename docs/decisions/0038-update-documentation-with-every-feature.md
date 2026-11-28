---
status: superseded by 0048
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Update the documentation with every new feature

## Context and Problem Statement

Documentation falls behind when it is written separately from features. When is it updated?

## Considered Options

* In the same pull request as the feature
* Later, in separate work

## Decision Outcome

Chosen option: "In the same pull request as the feature", because the owner requires documentation to be updated on new features.

### Consequences

* Good, because the site describes what the emitter does.
* Neutral, because [issue 52](https://github.com/two4suited/openapi.gen.serverside/issues/52) still covers writing the full guides.

### Confirmation

[AGENTS.md](../../AGENTS.md#documentation) states the rule, and reviews check it.

## Pros and Cons of the Options

### In the same pull request as the feature

* Good, because documentation and behaviour change together and are reviewed together.
* Bad, because each feature pull request is larger.

### Later, in separate work

* Good, because feature pull requests are smaller.
* Bad, because documentation drifts and gaps are easily forgotten.

## More Information

The owner stated this decision. The agent drafted the context, options, pros and cons.
