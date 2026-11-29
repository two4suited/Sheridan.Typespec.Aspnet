---
title: Authorization
description: Authentication from the spec, plus roles, policies and claims.
---

:::caution[Not enforced yet]
You can declare requirements, and the compile checks them, but the generated server does not check them, or authentication, yet. Anyone can call it. A compile warns with [`authorization-not-enforced`](/diagnostics/). Enforcement is being built in milestone M5.
:::

TypeSpec's `@useAuth` describes authentication. This library adds decorators for what a signed-in caller must have, on namespaces, interfaces and operations:

```typespec
import "@typespec/http";
import "sheridan-typespec-aspnet";

using Http;
using AspNet;

@useAuth(BearerAuth)
@service
namespace Shop;

@requiresRole("staff")
namespace Admin {
  @route("/items/{id}")
  @delete
  @requiresScope("items.write")
  op remove(@path id: string): void;
}
```

| Decorator | A caller meets it with |
|---|---|
| `@requiresRole("a", "b")` | Either role |
| `@requiresPolicy("a", "b")` | Either named ASP.NET Core policy |
| `@requiresClaim("type", "a", "b")` | A claim of that type with either value |
| `@requiresClaim("type")` | A claim of that type, with any value |
| `@requiresScope("a", "b")` | Either scope |

## Who may call an operation

| Rule | Decision |
|---|---|
| Within one decorator, any value is enough: `@requiresRole("a", "b")` allows either role | [ADR 0092](/decisions/0092-allow-any-value-within-a-decorator/) |
| Every decorator must be met, from the operation, its interface, those it extends and the namespaces around them. `op is` copies only what the source operation declares itself | [ADR 0092](/decisions/0092-allow-any-value-within-a-decorator/), [ADR 0093](/decisions/0093-add-requirements-down-the-hierarchy/) |
| Only `NoAuth` removes inherited requirements; a requirement on an anonymous operation is an error | [ADR 0093](/decisions/0093-add-requirements-down-the-hierarchy/) |
| OAuth2 and OpenID Connect scopes listed in `@useAuth` are enforced | [ADR 0094](/decisions/0094-enforce-oauth2-scopes-of-use-auth/) |
| An operation with no authentication declared requires sign-in; use `@useAuth(NoAuth)` to open it | [ADR 0095](/decisions/0095-require-sign-in-by-default/) |

Resource-based checks are planned for after 1.0.
