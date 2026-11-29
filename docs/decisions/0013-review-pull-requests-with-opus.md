---
status: superseded by 0082
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Review pull requests with Claude Opus before merging

## Context and Problem Statement

How do changes land in the repository?

## Considered Options

* Pull request, Opus review, fix, merge

## Decision Outcome

Chosen option: "Pull request, Opus review, fix, merge", because the owner set this workflow. No alternatives were discussed.

### Consequences

* Good, because problems are found before merge.
* Neutral, because the owner allows the agent to open pull requests and to merge them after fixing review findings.

### Confirmation

The workflow is documented under [issue 58](https://github.com/two4suited/openapi.gen.serverside/issues/58).

## Pros and Cons of the Options

### Pull request, Opus review, fix, merge

* Good, because every change is reviewed before it lands.
* Bad, because each change takes longer.

## More Information

The owner stated this decision. The agent drafted the context, pros and cons.
