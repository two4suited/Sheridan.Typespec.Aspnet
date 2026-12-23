---
status: accepted
date: 2026-12-23
decision-makers: Brian Sheridan
---

# Move a shipped version label even when set by hand

## Context and Problem Statement

[0186](0186-plan-versions-in-triage.md) keeps a version label the owner gave an issue by hand, and also moves the issues left open after a release to the next version. An issue with a hand-set label whose version has shipped falls under both rules. Which one wins?

## Considered Options

* Move it
* Keep the label and report it

## Decision Outcome

Chosen option: "Move it", because a label for a released version no longer plans anything.

This replaces the statement in 0186 that a version label set by hand is kept, once that version or a later one is released. A `backlog` label set by hand is still kept.

### Consequences

* Good, because a released version's label has no open issues.
* Bad, because triage changes a label a person set.

## More Information

[Sheridan.Skills issue 34](https://github.com/two4suited/Sheridan.Skills/issues/34). The agent chose the option.
