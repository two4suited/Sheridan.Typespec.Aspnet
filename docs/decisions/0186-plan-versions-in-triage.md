---
status: accepted, partly superseded by [0187](0187-release-planned-versions-without-approval.md) and [0193](0193-move-a-shipped-version-label-set-by-hand.md)
date: 2026-12-22
decision-makers: Brian Sheridan
---

# Plan issues for a version during triage

## Context and Problem Statement

Triage labels each open issue `now`, `next` or `later` ([0185](0185-order-issues-with-now-next-and-later.md)), but left it to the owner to plan an issue for a version, so every open issue was in `backlog`. The owner asked for the triage skill to put a version number on issues. Which version does it give them?

## Considered Options

* `now` issues get the next version, `next` issues the minor version after it, and `later` issues stay in `backlog`
* Every open issue gets a version
* The owner plans each issue

## Decision Outcome

Chosen option: "`now` issues get the next version, `next` issues the minor version after it, and `later` issues stay in `backlog`", because the order already says which release an issue is for, and a version two releases away would be a guess.

* The next version is a patch while everything unreleased and every `now` issue is a fix, documentation or internal, and a minor when one of them adds a feature. Triage asks the owner before planning a major version.
* A version label replaces `backlog` ([0146](0146-label-unplanned-issues-instead-of-a-backlog-milestone.md)).
* A version or `backlog` label the owner gave an issue by hand is kept.
* After a release, the version planned after it becomes the next version, and its issues become `now`.
* A version label is a plan. A release still needs the owner's approval ([0102](0102-release-alphas-only-when-asked.md)).

This replaces the statements in [0184](0184-triage-issues-with-a-shared-skill.md) and 0185 that the version stays the owner's choice, and extends [0147](0147-plan-releases-with-version-labels.md) to patch versions.

### Consequences

* Good, because a version's label shows what is left before it is ready.
* Bad, because the labels have to be moved when the next version turns out to have another number.

## More Information

The owner asked for version numbers on issues on 2026-12-22. The agent chose how they follow from `now`, `next` and `later`, and drafted the options.
