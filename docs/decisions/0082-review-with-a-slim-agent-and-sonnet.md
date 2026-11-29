---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Review pull requests with a slim agent, using Sonnet outside the emitter

## Context and Problem Statement

[0013](0013-review-pull-requests-with-opus.md) has Claude Opus review every pull request, and the reviews use many tokens. Local transcripts of 19 review agents, all on Opus 5.5, showed about 41.5 million cache-read, 2.1 million cache-write and 0.37 million output tokens: roughly $1.38 a review at API list prices. A median review took 25 turns and its first turn already held about 55,000 tokens, which every later turn reads again. How are reviews made cheaper?

## Considered Options

* A slim reviewer agent, with Sonnet for changes outside the emitter and Opus for the emitter
* A slim reviewer agent on Opus for every change
* A slim reviewer agent on Sonnet for every change
* Haiku for every change
* No change

## Decision Outcome

Chosen option: "A slim reviewer agent, with Sonnet for changes outside the emitter and Opus for the emitter", because the owner chose the slim agent with Sonnet, as recommended: Opus stays where a missed bug reaches users' generated code.

* Every review uses the [`reviewer` agent](../../.claude/agents/reviewer.md), which has only the read and shell tools, starts from the diff and does not rerun what CI runs.
* A pull request that changes `src/` or `lib/` is reviewed with Opus. Any other is reviewed with Sonnet, the agent's default.

### Consequences

* Good, because Sonnet 5.5 costs half as much as Opus 5.5 for the same tokens.
* Good, because a smaller starting context and a narrower task should use fewer tokens. Neither saving has been measured yet.
* Bad, because Sonnet may miss problems Opus would find. This has not been compared.
* Neutral, because this supersedes 0013. [0024](0024-run-pull-request-reviews-from-sessions.md) and [0052](0052-post-review-findings-with-their-solutions.md) still apply, with the review comment naming the model used.

### Confirmation

[CONTRIBUTING](../../CONTRIBUTING.md#pull-requests) describes the workflow and each review comment names its model.

## Pros and Cons of the Options

### A slim reviewer agent, with Sonnet for changes outside the emitter and Opus for the emitter

* Good, because most of the saving applies where the risk is lowest.
* Bad, because emitter reviews save only what the slim agent saves.

### A slim reviewer agent on Opus for every change

* Good, because review quality should change least.
* Bad, because it saves the least.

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
