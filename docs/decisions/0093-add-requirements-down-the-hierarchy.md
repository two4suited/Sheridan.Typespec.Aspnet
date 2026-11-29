---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Add authorization requirements together from parent to child

## Context and Problem Statement

Namespaces, interfaces and operations can each declare requirements, and `@useAuth(NoAuth)` allows anonymous calls. What applies to an operation?

## Considered Options

* Parents and children add together
* The nearest declaration replaces the others

## Decision Outcome

Chosen option: "Parents and children add together", because adding a rule to a child can then only tighten access.

* An operation must meet the requirements declared on it, on its interface and every interface that one extends, and on every namespace around it, up to the global namespace, including namespaces above a service ([ADR 0092](0092-allow-any-value-within-a-decorator.md)). An operation declared with `is` also carries what the operation it copies declares on itself, not what stands around that one. For an operation from an interface declared in another namespace, the namespaces around both apply.
* The authentication of an operation is the nearest `@useAuth`, found for each operation as TypeSpec resolves it. A service's default authentication is not used, as it is empty for a service that declares none.
* An operation is anonymous when one of the alternatives of that authentication consists of `NoAuth` alone.
* An alternative that holds `NoAuth` together with another scheme, and an empty list in `@useAuth`, are errors.
* An anonymous operation has no requirements. Those declared above the declaration whose `@useAuth` makes it anonymous are dropped.
* A requirement declared on that declaration, or anywhere below it down to the operation, is an error, so that a written requirement is never silently ignored.
* A child of an anonymous namespace that declares authentication of its own is not anonymous, and inherits every requirement above it.

In this table, "parent" is a namespace or interface around the operation.

| Parent | Child | The operation |
|---|---|---|
| Authenticated | nothing | Signed in |
| Authenticated, role `a` | nothing | Role `a` |
| Authenticated, role `a` | role `b` | Role `a` and role `b` |
| Authenticated, role `a` | role `a`, twice over | Role `a` |
| Authenticated, role `a` | scope `s` or `t` | Role `a`, and scope `s` or `t` |
| Authenticated, role `a` | `NoAuth` | Anonymous |
| Authenticated, role `a` | `NoAuth` or Bearer | Anonymous |
| Authenticated, role `a` | `NoAuth`, role `b` | Error |
| Authenticated | `NoAuth` together with Bearer | Error |
| Authenticated | `@useAuth([])` | Error |
| `NoAuth` | nothing | Anonymous |
| `NoAuth` | role `a` | Error |
| `NoAuth` | an interface or namespace with role `a`, holding the operation | Error |
| `NoAuth` | Bearer | Signed in |
| `NoAuth`, with role `a` above it | Bearer | Role `a` |
| `NoAuth`, with role `a` above it | nothing | Anonymous |
| `NoAuth` and role `a` on one declaration | anything | Error |
| No authentication declared | nothing | Signed in ([ADR 0095](0095-require-sign-in-by-default.md)) |
| No authentication declared | role `a` | Role `a` |
| Interface with role `a`, extended by another | operation of the extending interface | Role `a` |
| Namespace with role `a` around two services | operation of either service | Role `a` |

### Consequences

* Good, because access is loosened only by writing `NoAuth`.
* Bad, because a child cannot relax one inherited requirement; it must be moved from the parent.

### Confirmation

[Issue 37](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/37) tests every row.

## Pros and Cons of the Options

### The nearest declaration replaces the others

* Good, because it matches how `@useAuth` is inherited.
* Bad, because adding a rule to an operation could silently loosen its access.

## More Information

The owner chose addition, with `NoAuth` alone removing requirements and a requirement on an anonymous operation an error, on 2026-11-28. The agent drafted how requirements are inherited through interfaces and namespaces, the cases of optional authentication, tuples, empty lists, requirements below a `NoAuth`, a child of an anonymous namespace, and the table.
