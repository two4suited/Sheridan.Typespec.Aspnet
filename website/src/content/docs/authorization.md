---
title: Authorization
description: Authentication from the spec, plus roles, policies and claims.
---

The generated server enforces what the spec says, in both styles. **Every operation requires a signed-in caller unless the spec allows anonymous calls**: put `@useAuth(NoAuth)` on a namespace, interface or operation to open it.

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

`Add<Name>Api()` adds a handler for each scheme of the spec, named after it and [shared by the services](#several-services) that name it, and `Use<Name>Api()` adds the authentication and authorization middleware. `BearerAuth`, `OAuth2Auth` and `OpenIdConnectAuth` get a JWT bearer handler; `ApiKeyAuth`, `BasicAuth` and any other HTTP scheme get a generated one that asks [your validator](#api-keys-basic-and-other-http-schemes).

### Combining schemes

| In `@useAuth` | A caller signs in with |
|---|---|
| `A \| B` | Either |
| `[A, B]` | Both |
| `A \| NoAuth` | Nothing is needed. A caller who [signs in with `A`](#optional-sign-in) is known to your service |
| On an operation or interface | What it declares, in place of what is around it |

Schemes required together that read the same header, query value or cookie, such as `[BearerAuth, BasicAuth]`, which both read `Authorization`, are errors, as leaving one out would ask less than the spec does.

### Optional sign-in

An operation that offers `NoAuth` beside other schemes is open to anyone, and signs in a caller who sends credentials for one of them ([ADR 0188](/decisions/0188-sign-in-callers-where-anyone-may-call/)):

```typespec
@useAuth(BearerAuth | NoAuth)
@get op list(): Article[];
```

- `IRequestContext.User` is the signed-in caller when a way in `@useAuth` is met in full, with its scopes. The first one met is used.
- Otherwise the caller is anonymous: `User.Identity?.IsAuthenticated` is `false`. Wrong or expired credentials are not refused, and neither is a sign-in with another scheme, which your service is not told of.
- The schemes are tried as the operation is handled, so your own middleware sees only the caller that your default scheme gives.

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

A new host has an empty section to fill in. The server, which calls `Map<Name>Api()`, does not start until each scheme has an audience, in `ValidAudiences`, and an `Authority`, or a `ValidIssuer` with `SigningKeys`. To configure a scheme in code instead, do so after `Add<Name>Api()`, as the settings section replaces what is set before it. To try it locally, `dotnet user-jwts create --scheme BearerAuth` writes such a section for development. Keep keys out of source control.

### API keys, Basic and other HTTP schemes

For each such scheme the generated project declares an interface, such as `IApiKeyAuthValidator` or `IBasicAuthValidator`, and a new host gets a stub that refuses every credential:

```csharp
public class ApiKeyAuthValidator : IApiKeyAuthValidator
{
    public Task<ClaimsPrincipal?> ValidateAsync(string apiKey, CancellationToken cancellationToken) =>
        Task.FromResult<ClaimsPrincipal?>(null);
}
```

An HTTP scheme such as `{ type: AuthType.http; scheme: "SharedAccessKey" }` is handed what follows its name in `Authorization`, as sent, in `ValidateAsync(string credentials, …)`, and a challenge answers `401` with `WWW-Authenticate: SharedAccessKey` ([ADR 0152](/decisions/0152-judge-other-http-schemes-with-a-validator/)). Parse and compare the credentials yourself: they may hold commas and the parameters of other schemes, so refuse what you cannot parse.

Return a principal whose identity has an authentication type, or `null` to refuse. Compare secrets in constant time, such as with `CryptographicOperations.FixedTimeEquals`, store password hashes rather than passwords, and limit how often a caller may try. `Map<Name>Api()` does not let the app start until each validator is registered; the message gives the line.

A key is read from the header, query value or cookie the spec names. Keys in a query often end up in logs, and Basic authentication sends the password with every request, and the credentials of other HTTP schemes travel the same way, so serve all of them over [HTTPS](/https/) only. A browser sends cookies from other sites too, so a [cross-site request](/minimal-api/#cross-site-requests) that carries a cookie key is refused.

## Several services

Services of one spec that name a scheme alike share its handler, settings and validator, so a token, key or password accepted by one is accepted by the others. Where they should trust different callers, give a service handlers of its own ([ADR 0136](/decisions/0136-let-a-host-separate-the-authentication-of-a-service/)):

```csharp
builder.Services.AddShopApi();
builder.Services.SeparateShopAuthentication("Admin");
```

The name is the service's namespace as the spec writes it, such as `Admin` or `Contoso.Admin`. The method is generated where two or more services share a scheme name, and throws for a name that shares none. Each scheme the service shares then has a handler named `<service>.<scheme>`, and only that handler signs a caller in to the service:

- **Tokens:** configure it in a section of its own. `Map<Name>Api()` fails without it, and a handler left unconfigured refuses every token.

  ```json
  {
    "Authentication": {
      "Schemes": {
        "BearerAuth": { "Authority": "https://login.example.com", "ValidAudiences": ["shop"] },
        "Admin.BearerAuth": { "Authority": "https://login.example.com", "ValidAudiences": ["admin"] }
      }
    }
  }
  ```

  The section's name holds dots: those of the namespace, and one before the scheme. Many shells cannot export an environment variable with a dot in its name, such as `Authentication__Schemes__Admin.BearerAuth__Authority`. Where that stops you from setting it outside `appsettings.json`, configure the handler in code, after separating the service, reading the values from wherever you keep them:

  ```csharp
  builder.Services.SeparateShopAuthentication("Admin");
  builder.Services.Configure<JwtBearerOptions>("Admin.BearerAuth", options =>
  {
      options.Authority = "https://login.example.com";
      options.TokenValidationParameters.ValidAudiences = ["admin"];
  });
  ```

  `JwtBearerOptions` is in `Microsoft.AspNetCore.Authentication.JwtBearer`. A settings section of that name, where there is one, replaces what is set before it.

- **API keys, Basic and other HTTP schemes:** register a validator with the handler's name as its key. The validator registered without a key is not asked for this service, and `Map<Name>Api()` fails without the keyed one.

  ```csharp
  builder.Services.AddKeyedScoped<IApiKeyAuthValidator, AdminKeyValidator>("Admin.ApiKeyAuth");
  ```

Keep in mind:

- Separate handlers refuse each other's credentials only if you configure them differently. Two with the same authority and audience, or one validator, accept the same callers.
- Separate each service that should differ. Those you do not name keep sharing. `Map<Name>Api()` still checks the shared handlers, so if you separate every service, configure them too, or leave one service on them.
- A scheme only one service names is its own already, and keeps its name.
- Operations that declare no way to sign in use your default scheme, whichever service they are in.
- The versions of a [versioned service](/versioning/) are one service.

## Who may call an operation

| Rule | Decision |
|---|---|
| Within one decorator, any value is enough: `@requiresRole("a", "b")` allows either role | [ADR 0092](/decisions/0092-allow-any-value-within-a-decorator/) |
| Every decorator must be met, from the operation, its interface, those it extends and the namespaces around them. `op is` copies only what the source operation declares itself | [ADR 0092](/decisions/0092-allow-any-value-within-a-decorator/), [ADR 0093](/decisions/0093-add-requirements-down-the-hierarchy/) |
| Only `NoAuth` removes inherited requirements; a requirement on an anonymous operation is an error | [ADR 0093](/decisions/0093-add-requirements-down-the-hierarchy/) |
| OAuth2 and OpenID Connect scopes listed in `@useAuth` are enforced | [ADR 0094](/decisions/0094-enforce-oauth2-scopes-of-use-auth/) |
| An operation with no authentication declared requires sign-in; use `@useAuth(NoAuth)` to open it | [ADR 0095](/decisions/0095-require-sign-in-by-default/) |

## Operations declared elsewhere

TypeSpec reads the authentication of an operation from the operation, its interface and the namespaces around the operation. For one taken with `extends`, those are the namespaces around the source interface; for one copied with `is`, those around the copy. An operation taken from a library may therefore not get what you expect:

| What the spec does | Result |
|---|---|
| `extends` an interface that has `@useAuth` | That `@useAuth` is not read; its `@requires...` decorators are |
| `is` copies an operation | Only the operation's own `@useAuth` and decorators come with it, not those of its interface or namespace |
| A copy leaves behind a requirement around its source | Warning `unapplied-requirement` |
| A namespace's `NoAuth` opens an operation whose source asks for a sign-in | Warning `unapplied-authentication` |
| The service says `NoAuth`, but is not around the operation | Error `unread-anonymous` |

Where it matters, write `@useAuth` on your own interface or operation.

## Policies

Each operation that is not anonymous gets a policy, `Spec.<namespace>.<group>.<operation>`, with the version after `Spec` for a [versioned service](/versioning/), leaving out a part that repeats the one before it and numbered if the name is taken, in `Authorization/Policies.cs` ([ADR 0101](/decisions/0101-judge-each-operation-with-one-generated-policy/)). Each route is put under its policy with `RequireAuthorization()`, or `[Authorize]` on a controller action; one the spec leaves open gets `AllowAnonymous()` or `[AllowAnonymous]` ([ADR 0103](/decisions/0103-guard-every-generated-route/)). A caller nobody signed in is answered `401`, and one who signed in but does not have what is needed `403`, each with a [problem](/minimal-api/) as its body.

A policy named by `@requiresPolicy` is yours to declare. It is asked about the caller the operation signed in, so it cannot choose authentication schemes of its own, and names starting with `Spec.` belong to the generated policies. The app does not start without it:

```csharp
builder.Services.AddAuthorizationBuilder()
    .AddPolicy("Adults", policy => policy.RequireClaim("age", "adult"));
```

- Scopes are read from `scope` and `scp` claims, separated by spaces.
- Roles and claim types are those your scheme gives the user. JWT bearer renames some claims, such as `sub`, unless `MapInboundClaims` is off.
- A caller who sends two credentials has the roles and claims of both.

A policy named by `@requiresPolicy` is asked before your service runs, with the request as its resource. A rule that needs an object your service loads, such as "only the owner may edit", is asked from the service with [`IResourceAuthorizer`](/service-layer/#authorizing-against-a-loaded-object).

## In your host

`Use<Name>Api()` calls `UseAuthentication()` and then `UseAuthorization()`, so your host calls neither.

- **CORS:** call `app.UseCors(...)` before `Use<Name>Api()`. After it, a browser gets a `401` or `403` without CORS headers, and sees a CORS error instead.
- **Startup checks:** the app does not start when a policy the spec names is missing or chooses its own schemes, when a policy of yours takes a generated policy's name, or when a default scheme is needed and there is none. These are checked however you map the routes: by `Map<Name>Api()` when you call it, and for every host as the app starts, by what `Add<Name>Api()` registers ([ADR 0133](/decisions/0133-check-authorization-as-the-app-starts/)). All the spec's policies are checked, even if you map only some routes, or none. Where the server captures startup errors, as IIS does in-process, the app starts but answers every request with an error.
- **Call `Map<Name>Api()`** all the same. A host that maps the routes itself is not told at startup of a [token scheme left unconfigured](#authentication), which then refuses every token, of a [separated service](#several-services) without a validator of its own, whose calls then fail, or of a [service](/service-layer/#registration) that is not registered ([ADR 0134](/decisions/0134-leave-other-startup-checks-with-mapping/)).
- Serve the API over HTTPS only. The generated library does not enforce it. A new host [redirects HTTP to HTTPS](/https/) outside development, when it knows an HTTPS port; a host made earlier needs [a few lines](/https/#an-existing-host).
- Operations that take a form, requests that carry a cookie key, and requests with any cookie to a `POST` another site can send without a form are [refused from other sites](/minimal-api/#cross-site-requests).
- A caller who may not call is told so before any value is read or checked. A request for no route, or with a verb or content type no operation takes, is answered `404`, `405` or `415` without a sign-in.
- A bearer token that is refused is explained in the `WWW-Authenticate` header, as ASP.NET Core does; set `IncludeErrorDetails = false` on the scheme to leave that out.
- Services of one spec that name a scheme alike share its handler and settings until you [separate them](#several-services).
- A fallback policy of yours applies to your own routes. It does not change the generated ones, open or not. The OpenAPI document of development is a route of its own, which a fallback policy covers.
- Conventions you add to a group that `Map...Endpoints` returns add to what the spec says; `AllowAnonymous()` there would open the group, whatever the spec says.

### A spec that declares no authentication

The server then has no scheme of its own, so register one, such as `builder.Services.AddAuthentication().AddJwtBearer()`. With several, name the default one in `AddAuthentication`. Without a default scheme the app does not start, and lists the operations that need one ([ADR 0097](/decisions/0097-fail-startup-without-an-authentication-scheme/)).

The same applies to single operations that nothing around declares authentication for, while other operations declare some. A scheme the spec declares is accepted for them only when your host names it the default, such as `AddAuthentication("BearerAuth")`, even if it is the only scheme.

## Upgrading

Earlier versions required nobody to sign in. A spec without `@useAuth` now closes every operation: add `@useAuth(NoAuth)` where anyone may call, or register a scheme in your host.

Resource-based checks are asked from the service with [`IResourceAuthorizer`](/service-layer/#authorizing-against-a-loaded-object).
