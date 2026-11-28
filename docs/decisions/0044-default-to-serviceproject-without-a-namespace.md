---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Name the project ServiceProject when there is no service namespace

## Context and Problem Statement

How are projects named when a spec has no service namespace?

## Considered Options

* `ServiceProject`, with a warning
* Require the `project-name` option

## Decision Outcome

Chosen option: "`ServiceProject`, with a warning", because the owner chose it.

### Consequences

* Neutral, because `project-name` still overrides it.

### Confirmation

`test/naming.test.ts` and `test/options.test.ts` check it. Added by [issue 9](https://github.com/two4suited/openapi.gen.serverside/issues/9).

## Pros and Cons of the Options

### `ServiceProject`, with a warning

* Good, because such specs compile at once.
* Bad, because the name says nothing about the API.

### Require the `project-name` option

* Good, because names are deliberate.
* Bad, because a first compile fails.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
