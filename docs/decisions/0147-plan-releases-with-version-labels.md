---
status: accepted, partly superseded by [0187](0187-release-planned-versions-without-approval.md)
date: 2026-12-05
decision-makers: Brian Sheridan
---

# Plan releases with version labels

## Context and Problem Statement

[0059](0059-release-each-milestone-as-a-minor-version.md) planned each minor version as a milestone. After `v1.2.0` no open issue was planned for a version. How is the work of the next versions marked?

## Considered Options

* A label for each planned version, such as `v1.3.0`
* A milestone for each planned version
* No marking, choosing issues one at a time

## Decision Outcome

Chosen option: "A label for each planned version", because it says which version an issue is planned for without managing milestones.

### Consequences

* Good, because planning is one label on an issue, which can be moved to another version by changing it.
* Neutral, because only milestones go from 0059: the rest of it stands, with semantic `vX.Y.Z` tags, the last number for fixes, and alphas when asked.
* Neutral, because only the timing of [0048](0048-update-documentation-per-issue-and-per-milestone.md) changes: what was done when a milestone ended, there and in 0059, is done when every issue with a version's label is closed. The documentation is checked and the release proposed to the owner.
* Neutral, because closed milestones are kept. Issues planned for no version are labelled `backlog` ([0146](0146-label-unplanned-issues-instead-of-a-backlog-milestone.md)).
* Bad, because GitHub shows no progress bar for a label.

### Confirmation

Checked in review. Nothing is released without the owner asking or approving, as before ([0102](0102-release-alphas-only-when-asked.md)).

## Pros and Cons of the Options

### A label for each planned version

* Good, because it is quick to set and to change.
* Bad, because progress has to be counted from a filtered list.

### A milestone for each planned version

* Good, because GitHub shows its progress.
* Bad, because the owner does not want to keep milestones.

### No marking, choosing issues one at a time

* Good, because there is nothing to maintain.
* Bad, because the plan is not written down.

## More Information

The owner chose this on 2026-12-05, after the triage that labelled issues `v1.3.0`, `v1.4.0` and `v1.5.0`. The agent drafted the context, pros and cons.
