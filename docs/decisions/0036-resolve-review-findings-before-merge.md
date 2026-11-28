---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Resolve review findings before merging

## Context and Problem Statement

A review reports findings of different severity. Which must be dealt with before merge?

## Considered Options

* Fix or file significant findings; fix or decline minor ones
* Fix every finding
* Fix only blocking findings

## Decision Outcome

Chosen option: "Fix or file significant findings; fix or decline minor ones", because it keeps work moving without losing findings.

### Consequences

* Good, because the pull request records what happened to each finding.

### Confirmation

[CONTRIBUTING](../../CONTRIBUTING.md#pull-requests) describes it. Added by [issue 58](https://github.com/two4suited/openapi.gen.serverside/issues/58).

## Pros and Cons of the Options

### Fix or file significant findings; fix or decline minor ones

* Good, because nothing is silently dropped.
* Neutral, because a significant finding may be deferred with an issue and a reason.

### Fix every finding

* Good, because nothing is left.
* Bad, because minor points could block useful work.

### Fix only blocking findings

* Good, because merging is fast.
* Bad, because other findings are easily lost.

## More Information

The agent proposed this. The owner accepted it on 2026-11-27.
