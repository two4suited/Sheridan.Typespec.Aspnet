---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Update documentation with each issue, and check it after each milestone

## Context and Problem Statement

[0038](0038-update-documentation-with-every-feature.md) required documentation with every feature, and gaps still appeared. When is documentation updated?

## Considered Options

* With each issue, with a check at the end of each milestone
* With each issue only
* After each milestone only

## Decision Outcome

Chosen option: "With each issue, with a check at the end of each milestone", because the owner asked for it.

### Consequences

* Good, because a milestone is not done until its documentation is checked.
* Neutral, because this supersedes 0038.

### Confirmation

[AGENTS.md](../../AGENTS.md#documentation) lists the milestone check.

## Pros and Cons of the Options

### With each issue, with a check at the end of each milestone

* Good, because gaps left by an issue are caught.
* Bad, because each milestone ends with extra work.

### With each issue only

* Good, because there is no extra step.
* Bad, because gaps can stay unnoticed.

### After each milestone only

* Good, because issues stay smaller.
* Bad, because documentation is wrong in between.

## More Information

The owner stated this decision. The agent drafted the context, options, pros and cons.
