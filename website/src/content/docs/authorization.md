---
title: Authorization
description: Authentication from the spec, plus roles, policies and claims.
---

:::caution[Not enforced yet]
The server sets up [authentication](#authentication), but does not yet require anyone to sign in, and does not check requirements. Anyone can call it. A compile warns about declared requirements with [`authorization-not-enforced`](/diagnostics/). Enforcement is being built in milestone M5.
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

`Add<Name>Api()` adds a handler for each scheme of the spec, named after it, and `Use<Name>Api()` adds the authentication middleware. `BearerAuth`, `OAuth2Auth` and `OpenIdConnectAuth` get a JWT bearer handler; `ApiKeyAuth` and `BasicAuth` get a generated one that asks [your validator](#api-keys-and-basic-authentication).

### Combining schemes

| In `@useAuth` | A caller signs in with |
|---|---|
| `A \| B` | Either |
| `[A, B]` | Both |
| `A \| NoAuth` | Nothing is needed |
| On an operation or interface | What it declares, in place of what is around it |

Other HTTP schemes, such as Digest, and schemes required together that read the same header, query value or cookie, such as `[BearerAuth, BasicAuth]`, which both read `Authorization`, are errors, as leaving one out would ask less than the spec does.

### Tokens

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

### API keys and Basic authentication

For each such scheme the generated project declares an interface, such as `IApiKeyAuthValidator` or `IBasicAuthValidator`, and a new host gets a stub that refuses every credential:

```csharp
public class ApiKeyAuthValidator : IApiKeyAuthValidator
{
    public Task<ClaimsPrincipal?> ValidateAsync(string apiKey, CancellationToken cancellationToken) =>
        Task.FromResult<ClaimsPrincipal?>(null);
}
```

Return a principal whose identity has an authentication type, or `null` to refuse. Compare secrets in constant time, such as with `CryptographicOperations.FixedTimeEquals`, store password hashes rather than passwords, and limit how often a caller may try. The app does not start until each validator is registered; the message gives the line.

A key is read from the header, query value or cookie the spec names. Keys in a query often end up in logs, and Basic authentication sends the password with every request, so serve both over HTTPS only. A browser sends cookies from other sites too, so protect cookie keys against cross-site requests ([ADR 0099](/decisions/0099-judge-keys-and-passwords-with-a-validator-per-scheme/)).

## Who may call an operation

| Rule | Decision |
|---|---|
| Within one decorator, any value is enough: `@requiresRole("a", "b")` allows either role | [ADR 0092](/decisions/0092-allow-any-value-within-a-decorator/) |
| Every decorator must be met, from the operation, its interface, those it extends and the namespaces around them. `op is` copies only what the source operation declares itself | [ADR 0092](/decisions/0092-allow-any-value-within-a-decorator/), [ADR 0093](/decisions/0093-add-requirements-down-the-hierarchy/) |
| Only `NoAuth` removes inherited requirements; a requirement on an anonymous operation is an error | [ADR 0093](/decisions/0093-add-requirements-down-the-hierarchy/) |
| OAuth2 and OpenID Connect scopes listed in `@useAuth` are enforced | [ADR 0094](/decisions/0094-enforce-oauth2-scopes-of-use-auth/) |
| An operation with no authentication declared requires sign-in; use `@useAuth(NoAuth)` to open it | [ADR 0095](/decisions/0095-require-sign-in-by-default/) |

## Policies

Each operation that is not anonymous gets a policy, `Spec.<namespace>.<group>.<operation>`, leaving out a part that repeats the one before it and numbered if the name is taken, in `Authorization/Policies.cs` ([ADR 0101](/decisions/0101-judge-each-operation-with-one-generated-policy/)). It answers `401` to a caller nobody signed in, and `403` to one who signed in but does not have what is needed. The server does not apply the policies to its routes yet.

A policy named by `@requiresPolicy` is yours to declare. It is asked about the caller the operation signed in, so it cannot choose authentication schemes of its own, and names starting with `Spec.` belong to the generated policies. The app does not start without it:

```csharp
builder.Services.AddAuthorizationBuilder()
    .AddPolicy("Adults", policy => policy.RequireClaim("age", "adult"));
```

- Scopes are read from `scope` and `scp` claims, separated by spaces.
- Roles and claim types are those your scheme gives the user. JWT bearer renames some claims, such as `sub`, unless `MapInboundClaims` is off.
- A caller who sends two credentials has the roles and claims of both.

Resource-based checks are planned for after 1.0.
