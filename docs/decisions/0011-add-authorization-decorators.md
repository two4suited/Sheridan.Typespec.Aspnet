---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Add decorators for roles, policies, claims and scopes

## Context and Problem Statement

TypeSpec describes authentication with `@useAuth`, including OAuth2 scopes. The documentation reviewed showed no roles, policies or claims. What should this project add?

## Decision Drivers

* Express authorization in the spec
* Fit ASP.NET Core policy-based authorization

## Considered Options

* Roles
* Named policies
* Claims and scopes
* Resource-based checks

## Decision Outcome

Chosen option: "Roles, named policies, and claims and scopes", because the owner selected them. Resource-based checks were offered and not selected.

### Consequences

* Good, because specs can state who may call an operation.
* Neutral, because placement on namespaces, interfaces and operations is proposed and still to be settled in [issue 36](https://github.com/two4suited/openapi.gen.serverside/issues/36).
* Neutral, because the decorators live in the namespace chosen in [0002](0002-use-aspnet-decorator-namespace.md).
* Neutral, because resource-based checks are in the backlog ([issue 54](https://github.com/two4suited/openapi.gen.serverside/issues/54)).

### Confirmation

Semantics are settled in [issue 36](https://github.com/two4suited/openapi.gen.serverside/issues/36), implemented in [issue 37](https://github.com/two4suited/openapi.gen.serverside/issues/37) and reviewed in [issue 43](https://github.com/two4suited/openapi.gen.serverside/issues/43).

## Pros and Cons of the Options

### Roles

* Good, because it covers a common requirement.
* Bad, because it needs rules for combining and inheritance.

### Named policies

* Good, because developers keep complex rules in C#.
* Bad, because a missing policy must be detected at startup.

### Claims and scopes

* Good, because policies can be generated.
* Bad, because claim formats vary, such as `scope` and `scp`.

### Resource-based checks

* Good, because it supports rules such as only the owner may edit.
* Bad, because it needs hooks in the service layer.

## More Information

The owner chose from the options offered. The agent drafted the context, drivers, pros and cons.
