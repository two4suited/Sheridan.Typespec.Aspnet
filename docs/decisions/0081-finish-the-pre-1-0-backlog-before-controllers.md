---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Finish the pre-1.0 backlog before controllers

## Context and Problem Statement

Milestone 4, controllers, and three issues of the pre-1.0 backlog are both waiting: [void bodies](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/124), [server URL paths](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/125) and [several request content types](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/123). Which comes first?

## Considered Options

* The backlog, then milestone 4
* Milestone 4, then the backlog
* Both at the same time

## Decision Outcome

Chosen option: "The backlog, then milestone 4", because all three change the shared model or routing, so controllers are built on the finished behaviour. The order is 124, 125, 123, then milestone 4.

### Consequences

* Good, because controllers are checked against these behaviours once.
* Bad, because controllers start later.
* Neutral, because the backlog changes are released as alphas of `v0.4.0`.

### Confirmation

Checked in review.

## Pros and Cons of the Options

### The backlog, then milestone 4

* Good, because shared behaviour is settled before a second style uses it.
* Bad, because controllers start later.

### Milestone 4, then the backlog

* Good, because the second style arrives sooner.
* Bad, because each backlog change then has two styles to change and test.

### Both at the same time

* Good, because it may finish sooner.
* Bad, because both change the same files.

## More Information

The owner chose this on 2026-11-28.
