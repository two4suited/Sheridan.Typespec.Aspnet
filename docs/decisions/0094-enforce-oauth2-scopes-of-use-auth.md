---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Enforce the OAuth2 scopes that useAuth lists

## Context and Problem Statement

`@useAuth` can list OAuth2 scopes, which appear in the OpenAPI document. [ADR 0011](0011-add-authorization-decorators.md) also adds `@requiresScope`. Does the server check the scopes of `@useAuth`?

## Considered Options

* Enforce them
* Treat them as documentation only

## Decision Outcome

Chosen option: "Enforce them", because the server then does what the spec and its document say.

* The scopes of one way to authenticate are all required of a caller who uses it.
* Where `@useAuth` offers alternatives, a caller must meet one of them: its scheme and its scopes.
* `@requiresScope` is required besides, whichever alternative was used.

### Consequences

* Good, because a documented scope cannot go unchecked.
* Bad, because a spec whose listed scopes were meant as documentation refuses callers without them.

## Pros and Cons of the Options

### Treat them as documentation only

* Good, because only one place decides authorization.
* Bad, because the OpenAPI document would promise a check that is not made.

## More Information

The owner chose this on 2026-11-28. The agent drafted how alternatives combine, following TypeSpec's meaning of them.
