---
status: proposed
date: 2026-11-27
decision-makers: Brian Sheridan (pending)
---

# Choose the emitter option defaults

## Context and Problem Statement

The plan lists the options but not every default. `style` (`minimal`) and the host folder are already decided. What are the other defaults?

## Considered Options

* Scaffold the host and serve OpenAPI; tests and mocks off
* Scaffold everything by default
* Scaffold nothing by default

## Decision Outcome

Chosen option: "Scaffold the host and serve OpenAPI; tests and mocks off", because it gives a runnable result with the least that is unasked for.

### Consequences

* Good, because `scaffold-host` and `openapi` default to true, and `scaffold-tests`, `mocks` and `skip-format` to false.
* Neutral, because `collection-type` offers `array` (default) and `enumerable`, as Microsoft's alpha emitter does.

### Confirmation

`test/options.test.ts` checks each default. Added by [issue 7](https://github.com/two4suited/openapi.gen.serverside/issues/7).

## Pros and Cons of the Options

### Scaffold the host and serve OpenAPI; tests and mocks off

* Good, because a first compile gives a runnable project without extras.
* Bad, because tests must be asked for.

### Scaffold everything by default

* Good, because a new user sees all features.
* Bad, because it creates projects and sample data that may be unwanted.

### Scaffold nothing by default

* Good, because the emitter writes only generated code.
* Bad, because a first run does not give a runnable server.

## More Information

Proposed by the agent. Awaiting the owner.
