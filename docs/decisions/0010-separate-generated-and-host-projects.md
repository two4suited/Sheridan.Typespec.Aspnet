---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Separate generated code from developer code by project

## Context and Problem Statement

The emitter runs repeatedly. How is generated code kept apart from the developer's code?

## Decision Drivers

* Regeneration must never destroy developer code
* A fresh output should build and run

## Considered Options

* A generated project and a scaffolded host project
* One project with a `Generated/` folder
* Generated library only

## Decision Outcome

Chosen option: "A generated project and a scaffolded host project", because the owner chose it.

### Consequences

* Good, because the generated project can be rebuilt on every compile and the host is never overwritten.
* Bad, because all registration and pipeline setup has to live in generated extensions.

### Confirmation

Covered by [issue 19](https://github.com/two4suited/openapi.gen.serverside/issues/19), [issue 20](https://github.com/two4suited/openapi.gen.serverside/issues/20), [issue 22](https://github.com/two4suited/openapi.gen.serverside/issues/22).

## Pros and Cons of the Options

### A generated project and a scaffolded host project

* Good, because the boundary is obvious.
* Bad, because features added later cannot edit the existing host.

### One project with a `Generated/` folder

* Good, because the solution is simpler.
* Bad, because it is easier to edit the wrong file.

### Generated library only

* Good, because the emitter touches nothing else.
* Bad, because users create and wire up the web project themselves.

## More Information

The owner chose from the options offered. The agent drafted the context, drivers, pros and cons.
