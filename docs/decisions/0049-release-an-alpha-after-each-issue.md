---
status: superseded by ADR 0102
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Release an alpha after each issue that changes the emitter

## Context and Problem Statement

[0040](0040-let-the-agent-decide-when-to-release-alphas.md) let the agent choose when to release alphas. How often are they made?

## Considered Options

* After each issue with changes, with notes in the issue's pull request
* After each issue, with a separate release pull request
* When the agent sees fit

## Decision Outcome

Chosen option: "After each issue with changes, with notes in the issue's pull request", because the owner asked for a release after each issue; the agent put the notes in the issue's pull request.

### Consequences

* Neutral, because this supersedes 0040; other release kinds still need approval.

### Confirmation

[AGENTS.md](../../AGENTS.md#releases) states the rule.

## Pros and Cons of the Options

### After each issue with changes, with notes in the issue's pull request

* Good, because every change can be tried at once.
* Good, because one review covers the code and its notes.
* Bad, because there are many releases.

### After each issue, with a separate release pull request

* Good, because notes are reviewed on their own.
* Bad, because each issue needs two reviews.

### When the agent sees fit

* Good, because releases are meaningful steps.
* Bad, because changes wait to be released.

## More Information

The owner asked for an alpha release after each issue with changes. The agent drafted the record and chose where the notes go.
