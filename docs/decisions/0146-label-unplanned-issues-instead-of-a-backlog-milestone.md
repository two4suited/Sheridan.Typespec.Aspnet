---
status: accepted
date: 2026-12-05
decision-makers: Brian Sheridan
---

# Label unplanned issues instead of using a Backlog milestone

## Context and Problem Statement

The Backlog milestone held every open issue after 1.1, including those already labelled with a planned version such as `v1.3.0`. It never closes, and it does not say which issues are planned. How are unplanned issues marked?

## Considered Options

* A `backlog` label on issues not planned for a version, and no Backlog milestone
* Keep the Backlog milestone
* A milestone for each planned version, such as v1.3.0, and no Backlog milestone

## Decision Outcome

Chosen option: "A `backlog` label", because the owner chose it. The Backlog milestone never closes and mixes planned with unplanned issues. Planned issues already have version labels, so a milestone for each version would repeat them.

* An open issue planned for a version has that version's label.
* An open issue not planned for a version has the `backlog` label.
* The Backlog milestone is deleted.

### Consequences

* Good, because planned and unplanned work are told apart by one kind of mark.
* Bad, because nothing adds the label to a new issue, so it is added by hand.
* Neutral, because earlier records and release notes that name the Backlog milestone are left as written.
