---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Review pull requests with a slim reviewer agent

## Context and Problem Statement

[0013](0013-review-pull-requests-with-opus.md) has Claude Opus review every pull request, and the reviews use many tokens. Local transcripts of 19 review agents, all on Opus 5.5, showed about 41.5 million cache-read, 2.1 million cache-write and 0.37 million output tokens: roughly $1.38 a review at API list prices. A median review took 25 turns and its first turn already held about 55,000 tokens, which every later turn reads again. How are reviews made cheaper?

## Considered Options

* A slim reviewer agent on Opus
* A slim reviewer agent, with Sonnet outside the emitter and Opus for the emitter
* A slim reviewer agent on Sonnet for every change
* Haiku for every change
* No change

## Decision Outcome

Chosen option: "A slim reviewer agent on Opus", because the owner chose it, after first choosing Sonnet outside the emitter.

Every review uses the [`reviewer` agent](../../.claude/agents/reviewer.md), which runs Opus, has only the read and shell tools, starts from the diff and does not rerun what CI runs.

Findings are fixed with Claude Sonnet, not Opus, because the owner asked for it: by the session if it runs Sonnet, otherwise by a subagent set to Sonnet.

### Consequences

* Good, because a smaller starting context and a narrower task should use fewer tokens. The saving has not been measured.
* Good, because Sonnet 5.5 costs half as much as Opus 5.5 for the same tokens, so fixing is cheaper.
* Bad, because a reviewer that reads less and reruns less may miss problems.
* Neutral, because [0013](0013-review-pull-requests-with-opus.md), [0024](0024-run-pull-request-reviews-from-sessions.md) and [0052](0052-post-review-findings-with-their-solutions.md) still apply.

### Confirmation

[CONTRIBUTING](../../CONTRIBUTING.md#pull-requests) names the agent and the model for fixes.

## Pros and Cons of the Options

### A slim reviewer agent on Opus

* Good, because the model that has been finding problems stays.
* Bad, because it saves the least of the changes considered.

### A slim reviewer agent, with Sonnet outside the emitter and Opus for the emitter

* Good, because Sonnet 5.5 costs half as much as Opus 5.5 for the same tokens.
* Bad, because the model has to be picked for each pull request, and Sonnet has not been compared with Opus.

### A slim reviewer agent on Sonnet for every change

* Good, because it halves the price of every review.
* Bad, because the emitter is where a missed bug costs most.

### Haiku for every change

* Good, because it is far cheaper.
* Bad, because it is not trusted as the only reviewer before a merge.

### No change

* Good, because the reviews are known to find problems.
* Bad, because the cost stays.

## More Information

The owner chose from the options offered. The agent measured the usage and drafted this record.
