---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Allow any value within an authorization decorator, and require every decorator

## Context and Problem Statement

[ADR 0011](0011-add-authorization-decorators.md) adds decorators for roles, named policies, claims and scopes. A decorator can name several values, and an operation can carry several decorators. Which combinations may call it?

## Considered Options

* Any value within a decorator, every decorator
* Every value in every decorator
* Any role, but every scope

## Decision Outcome

Chosen option: "Any value within a decorator, every decorator", because it is how ASP.NET Core reads `[Authorize(Roles = "a,b")]` and stacked attributes.

| Decorator | A caller meets it with |
|---|---|
| `@requiresRole("a", "b")` | Role `a` or role `b` |
| `@requiresPolicy("a", "b")` | Policy `a` or policy `b` |
| `@requiresClaim("type", "a", "b")` | A claim of that type with value `a` or `b` |
| `@requiresClaim("type")` | A claim of that type, with any value |
| `@requiresScope("a", "b")` | Scope `a` or scope `b` |

A caller must meet every decorator that applies, including a repeated one: `@requiresRole("a") @requiresRole("b")` needs both roles.

### Consequences

* Good, because both "or" and "and" can be written without a named policy.
* Bad, because someone used to OAuth may expect several scopes in one decorator all to be required.

## Pros and Cons of the Options

### Every value in every decorator

* Good, because a mistake makes access stricter.
* Bad, because "either role" would need a named policy.

### Any role, but every scope

* Good, because each reads as it is commonly meant.
* Bad, because the rule differs by decorator.

## More Information

The owner chose this on 2026-11-28 from options the agent drafted. The agent proposed the forms of `@requiresClaim`.
