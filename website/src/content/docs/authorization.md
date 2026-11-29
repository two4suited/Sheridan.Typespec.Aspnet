---
title: Authorization
description: Authentication from the spec, plus roles, policies and claims.
---

:::note[Not available yet]
Authentication and authorization are being built in milestone M5. Nothing on this page works yet.
:::

TypeSpec's `@useAuth` describes authentication. This library will add decorators in the `AspNet` namespace for roles, named ASP.NET Core policies, claims and scopes, on namespaces, interfaces and operations.

## Who may call an operation

| Rule | Decision |
|---|---|
| Within one decorator, any value is enough: `@requiresRole("a", "b")` allows either role | [ADR 0092](/decisions/0092-allow-any-value-within-a-decorator/) |
| Every decorator must be met, from the operation, its interface and its namespaces | [ADR 0092](/decisions/0092-allow-any-value-within-a-decorator/), [ADR 0093](/decisions/0093-add-requirements-down-the-hierarchy/) |
| Only `NoAuth` removes inherited requirements; a requirement on an anonymous operation is an error | [ADR 0093](/decisions/0093-add-requirements-down-the-hierarchy/) |
| OAuth2 and OpenID Connect scopes listed in `@useAuth` are enforced | [ADR 0094](/decisions/0094-enforce-oauth2-scopes-of-use-auth/) |
| An operation with no authentication declared requires sign-in; use `@useAuth(NoAuth)` to open it | [ADR 0095](/decisions/0095-require-sign-in-by-default/) |

Resource-based checks are planned for after 1.0.
