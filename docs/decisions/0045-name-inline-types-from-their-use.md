---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Name inline types from where they are used

## Context and Problem Statement

Types written inline have no name. What are they called, and what happens when names clash?

## Considered Options

* From the first use, numbering only as a last resort with a warning
* Numbered names

## Decision Outcome

Chosen option: "From the first use, numbering only as a last resort with a warning", because it gives readable names and never numbers silently.

### Consequences

* Good, because every numbered name is reported.

### Confirmation

`test/naming.test.ts` and `test/options.test.ts` check it. Added by [issue 9](https://github.com/two4suited/openapi.gen.serverside/issues/9).

## Pros and Cons of the Options

### From the first use, numbering only as a last resort with a warning

* Good, because names are readable and stable.
* Bad, because moving the first use renames the type.

### Numbered names

* Good, because it is simple.
* Bad, because names mean nothing, a reported fault of Microsoft's alpha emitter.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
