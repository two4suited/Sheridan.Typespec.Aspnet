---
title: Authorization
description: Authentication from the spec, plus roles, policies and claims.
---

:::caution[Not enforced yet]
The server sets up [JWT bearer authentication](#authentication), but does not yet require anyone to sign in, and does not check requirements. Anyone can call it. A compile warns about declared requirements with [`authorization-not-enforced`](/diagnostics/). Enforcement is being built in milestone M5.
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

## Authentication

For `BearerAuth`, `OAuth2Auth` and `OpenIdConnectAuth`, `Add<Name>Api()` adds a JWT bearer handler for each scheme, named after it, and `Use<Name>Api()` adds the authentication middleware. API key and Basic authentication are not generated yet.

Say whose tokens to accept in your host's settings, in the section ASP.NET Core reads ([ADR 0098](/decisions/0098-configure-jwt-bearer-from-the-frameworks-sections/)):

```json
{
  "Authentication": {
    "Schemes": {
      "BearerAuth": {
        "Authority": "https://login.example.com",
        "ValidAudiences": ["my-api"]
      }
    }
  }
}
```

A new host has an empty section to fill in. The server does not start until each scheme has an audience, in `ValidAudiences`, and an `Authority`, or a `ValidIssuer` with `SigningKeys`. To configure a scheme in code instead, do so after `Add<Name>Api()`, as the settings section replaces what is set before it. To try it locally, `dotnet user-jwts create --scheme BearerAuth` writes such a section for development. Keep keys out of source control.

## Who may call an operation

| Rule | Decision |
|---|---|
| Within one decorator, any value is enough: `@requiresRole("a", "b")` allows either role | [ADR 0092](/decisions/0092-allow-any-value-within-a-decorator/) |
| Every decorator must be met, from the operation, its interface, those it extends and the namespaces around them. `op is` copies only what the source operation declares itself | [ADR 0092](/decisions/0092-allow-any-value-within-a-decorator/), [ADR 0093](/decisions/0093-add-requirements-down-the-hierarchy/) |
| Only `NoAuth` removes inherited requirements; a requirement on an anonymous operation is an error | [ADR 0093](/decisions/0093-add-requirements-down-the-hierarchy/) |
| OAuth2 and OpenID Connect scopes listed in `@useAuth` are enforced | [ADR 0094](/decisions/0094-enforce-oauth2-scopes-of-use-auth/) |
| An operation with no authentication declared requires sign-in; use `@useAuth(NoAuth)` to open it | [ADR 0095](/decisions/0095-require-sign-in-by-default/) |

Resource-based checks are planned for after 1.0.
