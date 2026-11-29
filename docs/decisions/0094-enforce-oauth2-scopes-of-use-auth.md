---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Enforce the scopes that useAuth lists

## Context and Problem Statement

`@useAuth` can list the scopes of OAuth2 and of OpenID Connect, which appear in the OpenAPI document. [ADR 0011](0011-add-authorization-decorators.md) also adds `@requiresScope`. Does the server check the scopes of `@useAuth`?

## Considered Options

* Enforce them
* Treat them as documentation only

## Decision Outcome

Chosen option: "Enforce them", because the server then does what the spec and its document say.

* The scopes of one way to authenticate are all required of a caller who uses it.
* Where `@useAuth` offers alternatives, a caller must meet one of them: its scheme and its scopes.
* The same holds for OpenID Connect as for OAuth2.
* `@requiresScope` is required besides, whichever alternative was used.
* A caller has a scope when it is one of the space-separated values of a `scope` or `scp` claim, whatever name inbound claim mapping gives `scp`.
* Which alternative a caller used is told by the authentication scheme that signed them in, not by what the token looks like. Where two alternatives share one handler and authority, a token that meets either is accepted, as TypeSpec's alternatives say.

| `@useAuth` | Decorator | A caller needs |
|---|---|---|
| OAuth2 with scopes `r`, `w` | none | `r` and `w` |
| OAuth2 with scope `r` | scope `s` or `t` | `r`, and `s` or `t` |
| OAuth2 with scope `r`, or OAuth2 with scope `w` | none | `r` with the first, or `w` with the second |
| OAuth2 with scope `r`, or an API key | none | `r` with OAuth2, or the key |
| OAuth2 with scope `r`, or an API key | role `a` | Role `a`, and `r` with OAuth2 or the key |
| OAuth2 with scope `r`, or `NoAuth` | none | Nothing: anonymous |

### Consequences

* Good, because a documented scope cannot go unchecked.
* Bad, because a spec whose listed scopes were meant as documentation refuses callers without them.

## Pros and Cons of the Options

### Treat them as documentation only

* Good, because only one place decides authorization.
* Bad, because the OpenAPI document would promise a check that is not made.

## More Information

The owner chose this on 2026-11-28. The agent drafted how alternatives combine, following TypeSpec's meaning of them, the extension to OpenID Connect, where scopes are read from, and the table.
