---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Fail at startup when sign-in is required and no scheme is registered

## Context and Problem Statement

[ADR 0095](0095-require-sign-in-by-default.md) requires sign-in unless the spec allows anonymous calls. A spec that declares no authentication gives the generated server no scheme. What happens when the host registers none either?

## Considered Options

* Fail at startup
* Start, and answer every protected call with 401
* Generate JWT bearer authentication by default

## Decision Outcome

Chosen option: "Fail at startup", because the fault then shows at once. The message says to register an authentication scheme or to add `@useAuth(NoAuth)`.

### Consequences

* Good, because a server cannot run with operations nobody can call.
* Bad, because every spec that declares no authentication needs a change before its server starts again.

### Confirmation

[Issue 42](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/42), which applies authorization, adds the check with a test.

## Pros and Cons of the Options

### Start, and answer every protected call with 401

* Good, because it is safe and the server runs.
* Bad, because it is noticed only when someone calls.

### Generate JWT bearer authentication by default

* Good, because it works with configuration alone.
* Bad, because it adds authentication the spec never declared.

## More Information

The owner chose this on 2026-11-28.
