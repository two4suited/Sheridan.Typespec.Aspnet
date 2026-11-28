---
status: superseded by 0049
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Let the agent decide when to release alphas

## Context and Problem Statement

Pushing a release tag needed the owner's approval each time. Who decides when a release is made?

## Considered Options

* The agent decides for alpha releases
* The owner approves every release

## Decision Outcome

Chosen option: "The agent decides for alpha releases", because the owner allowed it.

### Consequences

* Good, because release notes are still reviewed in a pull request before the tag.
* Neutral, because beta, release candidate and stable releases still need the owner's approval.

### Confirmation

[AGENTS.md](../../AGENTS.md#releases) states the rule.

## Pros and Cons of the Options

### The agent decides for alpha releases

* Good, because alphas can follow progress without waiting.
* Bad, because a release can appear before the owner has looked at it.

### The owner approves every release

* Good, because nothing is released unexpectedly.
* Bad, because work waits on each approval.

## More Information

The owner stated this decision. The agent drafted the context, options, pros and cons, and limited it to alphas as the owner described.
