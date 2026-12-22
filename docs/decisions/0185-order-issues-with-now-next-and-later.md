---
status: accepted, partly superseded by [0186](0186-plan-versions-in-triage.md)
date: 2026-12-22
decision-makers: Brian Sheridan
---

# Order issues with now, next and later

## Context and Problem Statement

A priority label says how bad an issue is ([0184](0184-triage-issues-with-a-shared-skill.md)), and a version label says which release it is planned for ([0147](0147-plan-releases-with-version-labels.md)). Neither says what to take first, and most open issues have no version. The owner asked for now, next and later, based on perceived impact and releases. How do they fit with the labels in use?

## Considered Options

* `now`, `next` and `later` labels beside the priority and version labels
* `now`, `next` and `later` in place of the priority labels
* Only the version labels

## Decision Outcome

Chosen option: "`now`, `next` and `later` labels beside the priority and version labels", because an issue of medium priority can still have to be fixed before the next release.

* `now`: finish it before the next release. An issue planned for that version is always `now`.
* `next`: aim to finish it in the release after that.
* `later`: it can wait.
* Each open issue has one of them, unless it is a question. The [`triage-issues` skill](../../.claude/skills/triage-issues/SKILL.md) says how to choose.
* They are advice. An issue keeps its version or `backlog` label, and which version it goes in stays the owner's choice.

### Consequences

* Good, because the next piece of work can be found with one filter.
* Bad, because the labels go out of date with each release, so they should be looked over again after one.

## More Information

The owner asked for the three labels on 2026-12-22. The agent chose how they relate to the existing labels, and drafted the options.
