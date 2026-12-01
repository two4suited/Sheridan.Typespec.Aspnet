---
status: accepted
date: 2026-11-30
decision-makers: Brian Sheridan
---

# Refuse a scaffolded host without a generated project

## Context and Problem Statement

A scaffolded host refers to the generated project. What happens with `generated-project: false` and `scaffold-host: true`?

## Considered Options

* Report an error
* Add an option naming the project to refer to
* Scaffold the host with no project reference, and warn

## Decision Outcome

Chosen option: "Report an error", `host-needs-project`, because the owner chose it. It is the smallest change, and an option naming a project can be added later without breaking anything.

### Consequences

* Good, because no host is created that does not build.
* Bad, because someone with their own contracts project writes the host too.

### Confirmation

Covered by `test/options.test.ts`.

## Pros and Cons of the Options

### Report an error

* Good, because it needs no new option.
* Bad, because the two settings cannot be combined.

### Add an option naming the project

* Good, because a host could still be scaffolded.
* Bad, because it is another option, whose path must be checked.

### Scaffold with no reference

* Good, because most of the host is created.
* Bad, because it does not build until edited.
