---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Require sign-in for operations unless the spec allows anonymous calls

## Context and Problem Statement

An operation may have no authentication declared anywhere above it. May anyone call it?

## Considered Options

* Anonymous, with an option to require sign-in
* Require sign-in
* Anonymous, with no option

## Decision Outcome

Chosen option: "Require sign-in", because the server is then closed unless the spec opens it. Only `NoAuth` allows anonymous calls ([ADR 0093](0093-add-requirements-down-the-hierarchy.md)).

### Consequences

* Good, because forgetting to declare authentication does not expose an operation.
* Bad, because every spec without `@useAuth` stops accepting anonymous calls. This breaks existing servers on upgrade, and the release notes must say to add `@useAuth(NoAuth)` for open operations.
* Bad, because with no authentication declared, the generated server has no scheme of its own to sign callers in with, so the host has to register one.

### Confirmation

[Issue 42](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/42) tests 401 and 403 responses against both styles.

## Pros and Cons of the Options

### Anonymous, with an option to require sign-in

* Good, because it follows the spec and ASP.NET Core, and existing servers keep working.
* Bad, because forgetting authentication leaves an operation open.

### Anonymous, with no option

* Good, because there is least to build.
* Bad, because a closed default would need code in every host.

## More Information

The owner chose this on 2026-11-28, over the agent's recommendation of an anonymous default with an option. How a server without a declared scheme starts and answers is to be settled in [issue 38](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/38).
