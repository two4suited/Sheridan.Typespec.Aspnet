---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Run pull request reviews from agent sessions

## Context and Problem Statement

Pull requests are reviewed with Claude Opus. Where does that review run?

## Considered Options

* Started from a Claude Code session
* Also as a GitHub Action

## Decision Outcome

Chosen option: "Started from a Claude Code session", because the owner chose it.

### Consequences

* Good, because there is nothing to configure.

### Confirmation

The workflow is documented under [issue 58](https://github.com/two4suited/openapi.gen.serverside/issues/58).

## Pros and Cons of the Options

### Started from a Claude Code session

* Good, because no API credential is stored in the repository.
* Bad, because a pull request opened without a session is not reviewed automatically.

### Also as a GitHub Action

* Good, because every pull request is reviewed automatically.
* Bad, because it needs an API key secret and is billed by use.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
