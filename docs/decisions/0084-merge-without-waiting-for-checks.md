---
status: accepted, partly superseded by [0191](0191-skip-ci-for-the-owners-pull-requests.md)
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Merge without waiting for checks that are still running

## Context and Problem Statement

Pull requests were merged only when CI passed. Waiting for it, several minutes after each push, stalled agent sessions. May a pull request be merged while checks are still running?

## Considered Options

* Merge once GitHub reports it can be merged and no check has failed
* Merge only when CI passes

## Decision Outcome

Chosen option: "Merge once GitHub reports it can be merged and no check has failed", because the checks run locally before each push, and work does not wait for CI. A failed check or a conflict is still fixed before merging.

### Consequences

* Good, because work continues at once.
* Bad, because `main` can receive a change that CI then rejects. It is fixed before anything else merges.
* Neutral, because the release workflow still builds and tests before it releases.

### Confirmation

Checked after merging, in the CI run on `main`.

## Pros and Cons of the Options

### Merge without waiting

* Good, because nothing stalls.
* Bad, because a failure is found after the merge.

### Merge only when CI passes

* Good, because `main` receives only checked changes.
* Bad, because each pull request waits for CI.

## More Information

The owner chose this on 2026-11-28.
