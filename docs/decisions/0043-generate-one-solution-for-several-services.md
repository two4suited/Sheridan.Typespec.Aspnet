---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Generate one solution for several services

## Context and Problem Statement

What is generated when a spec has several `@service` namespaces?

## Considered Options

* One solution with a namespace per service
* One solution per service
* Not supported yet

## Decision Outcome

Chosen option: "One solution with a namespace per service", because the owner chose it.

### Consequences

* Good, because one host serves every service.

### Confirmation

`test/naming.test.ts` and `test/options.test.ts` check it. Added by [issue 9](https://github.com/two4suited/openapi.gen.serverside/issues/9).

## Pros and Cons of the Options

### One solution with a namespace per service

* Good, because shared types and one host stay simple.
* Bad, because `project-name` must be set.

### One solution per service

* Good, because services stay independent.
* Bad, because there are more projects to run.

### Not supported yet

* Good, because there is less to build.
* Bad, because such specs cannot be used.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
