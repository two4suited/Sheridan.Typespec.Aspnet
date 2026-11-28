---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Post review findings on the pull request with their solutions

## Context and Problem Statement

[0050](0050-record-reviews-as-a-summary-and-tables.md) set the layout of review comments. Their outcome column said whether a finding was fixed, not how. What must the pull request show?

## Considered Options

* Each Opus finding with the solution applied
* Each finding with only its outcome

## Decision Outcome

Chosen option: "Each Opus finding with the solution applied", because the owner asked for the feedback to be added to the pull request with the solution.

### Consequences

* Good, because the pull request records both the feedback and the response.
* Neutral, because this supersedes 0050 and keeps its layout.

### Confirmation

[AGENTS.md](../../AGENTS.md#pull-requests) requires it and [CONTRIBUTING](../../CONTRIBUTING.md#pull-requests) holds the template.

## Pros and Cons of the Options

### Each Opus finding with the solution applied

* Good, because a reader sees the problem and what was done without reading the diff.
* Bad, because the comment takes longer to write.

### Each finding with only its outcome

* Good, because it is short.
* Bad, because the fix has to be dug out of the commits.

## More Information

The owner stated this decision. The agent drafted the context, options, pros and cons.
