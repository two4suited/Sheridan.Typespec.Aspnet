---
status: accepted
date: 2026-12-23
decision-makers: Brian Sheridan
---

# Comment on issues while working on them

## Context and Problem Statement

Work on an issue mostly showed up as a pull request and a closed issue. The owner asked for more information in the comments about what is going on in the work, in every repository. Where is it written, and when is it posted?

## Considered Options

* Comments on the issue at set points in the work
* Comments on the pull request only
* One summary when the issue closes

## Decision Outcome

Chosen option: "Comments on the issue at set points in the work", because the issue exists before the pull request and also when the work stops without one.

The points are: starting, findings that change the picture, the pull request, each review round, stopping early, and done. The [work-on-issue skill](../../.claude/skills/work-on-issue/SKILL.md#comment-on-the-issue-as-you-go) says what goes in each. Review findings are still posted on the pull request ([0052](0052-post-review-findings-with-their-solutions.md)). The other Sheridan repositories take the same rule.

### Consequences

* Good, because the state of the work can be read on the issue, including work that stopped.
* Bad, because an issue gets several comments, in a public repository, so secrets, local paths and personal data must be kept out.

### Confirmation

The skill, `AGENTS.md` and `CONTRIBUTING.md` state the rule.

## More Information

The owner asked for the comments. Claude chose the points at which they are posted and what goes in each.
