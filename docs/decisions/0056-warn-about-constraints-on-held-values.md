---
status: superseded by 0141
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Warn about constraints on held values

## Context and Problem Statement

Constraints on array items, dictionary values and additional properties are not checked, silently. What does the emitter do about them?

## Considered Options

* Report a warning
* Generate checks for them

## Decision Outcome

Chosen option: "Report a warning", because it removes the silent gap now and leaves checking to a later change.

### Consequences

* Bad, because such constraints are still not enforced.

### Confirmation

`test/models-render.test.ts` covers the warnings. Added by [issue 90](https://github.com/two4suited/openapi.gen.serverside/issues/90).

## Pros and Cons of the Options

### Report a warning

* Good, because nothing is lost without notice, with little code.
* Bad, because the developer must check them.

### Generate checks for them

* Good, because requests are validated as the spec says.
* Bad, because it needs attributes for every shape of nesting, and how errors are named is not settled.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
