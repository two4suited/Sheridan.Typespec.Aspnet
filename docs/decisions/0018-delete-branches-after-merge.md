---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Delete branches after their pull request merges

## Context and Problem Statement

Merged branches were accumulating. What happens to a branch after its pull request merges?

## Considered Options

* Delete it
* Keep it

## Decision Outcome

Chosen option: "Delete it", because the owner asked for it.

### Consequences

* Good, because the repository stays tidy.

### Confirmation

The repository setting that deletes head branches on merge is on. Local branches are deleted by whoever created them.

## Pros and Cons of the Options

### Delete it

* Good, because the branch list shows only work in progress.
* Neutral, because the commits stay reachable from `main`.

### Keep it

* Good, because nothing needs configuring.
* Bad, because stale branches accumulate.

## More Information

The owner stated this decision. The agent drafted the context, pros and cons.
