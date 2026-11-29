---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Refuse ways to sign in that cannot be asked of a caller

## Context and Problem Statement

`@useAuth` can name schemes a generated server has no handler for, and require together schemes that one request cannot both carry ([issue 40](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/40)). What does the compile do?

## Considered Options

* An error
* A warning, leaving the scheme out
* Generate it, and let every such request fail

## Decision Outcome

Chosen option: "An error", because a server must never ask less of a caller than the spec does.

* An HTTP scheme other than Bearer and Basic is an error, in any alternative of an operation that is not anonymous.
* Requiring together two schemes that read the same header, query value or cookie, such as two that read `Authorization`, is an error, as a request has one. A scheme written twice is one scheme.
* An anonymous operation is not checked, as nothing is asked of its callers.

### Consequences

* Good, because nothing is silently weaker than the spec.
* Bad, because a spec offering such a scheme as one alternative of several cannot be compiled until it is removed.

## Pros and Cons of the Options

### A warning, leaving the scheme out

* Good, because more specs compile.
* Bad, because leaving a scheme out of a required set asks less of a caller.

### Generate it, and let every such request fail

* Good, because there is nothing to report.
* Bad, because the fault is found only by callers.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-29.
