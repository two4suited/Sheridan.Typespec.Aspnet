---
status: accepted, partly superseded by [0187](0187-release-planned-versions-without-approval.md)
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Do the pull request workflow without asking

## Context and Problem Statement

After finishing work, the agent offered to open the pull request and to run the review, and waited for a reply. The owner wants no prompts for these steps. What does the agent ask?

## Considered Options

* Do the whole pull request workflow without asking, and ask only questions that need a decision
* Ask before each step of the workflow

## Decision Outcome

Chosen option: "Do the whole pull request workflow without asking, and ask only questions that need a decision", because the owner asked for it. The agent commits, pushes, opens the pull request, has it reviewed, posts the findings, fixes them and merges, as [AGENTS.md](../../AGENTS.md) describes. A release, a tag or another choice between approaches is still the owner's decision.

### Consequences

* Good, because no step waits on a confirmation the owner would always give.
* Bad, because the owner sees a pull request only once it exists, and relies on the review.
