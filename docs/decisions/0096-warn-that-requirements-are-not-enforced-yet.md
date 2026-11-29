---
status: superseded by ADR 0103
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Warn that declared requirements are not enforced yet

## Context and Problem Statement

[Issue 37](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/37) adds the authorization decorators, and later issues make the server enforce them. Alpha releases in between let a spec declare a role that nothing checks. How is that told?

## Considered Options

* A warning on each declaration with a requirement
* An error until enforcement exists
* Documentation only

## Decision Outcome

Chosen option: "A warning on each declaration with a requirement", because the decorators can be tried while a compile still says they protect nothing. The warning, `authorization-not-enforced`, is removed by [issue 42](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/42).

### Consequences

* Good, because nobody can mistake a declared role for a checked one without ignoring a warning.
* Bad, because `@useAuth` without a requirement is not warned about, as it was not before.

## Pros and Cons of the Options

### An error until enforcement exists

* Good, because nothing could ship unprotected.
* Bad, because the decorators could not be used at all until the milestone ends.

### Documentation only

* Good, because there is nothing to build.
* Bad, because a reader of the spec would believe it is enforced.

## More Information

Proposed by the agent.
