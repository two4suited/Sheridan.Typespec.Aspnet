---
status: accepted
date: 2026-12-22
decision-makers: Claude, for the owner
---

# Sign in callers who send credentials where anyone may call

## Context and Problem Statement

`@useAuth(A | NoAuth)` lets anyone call an operation, and says that a caller may also sign in. The generated route allowed anonymous calls and tried no scheme, so the service saw a signed-in caller only if the host's default scheme happened to be the one used ([issue 353](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/353)). How does a service learn who called such an operation?

## Considered Options

* Try the schemes the operation names, as it is handled, and refuse nobody
* Give the operation a policy that is always met and names the schemes
* Document that such an operation never knows its caller

## Decision Outcome

Chosen option: "Try the schemes the operation names, as it is handled, and refuse nobody", because the spec offers the sign-in for the service to use, and a policy cannot keep the ways of signing in apart ([0101](0101-judge-each-operation-with-one-generated-policy.md)).

* The ways in `@useAuth` are tried in order. The caller is signed in with the first that is met in full: every scheme of it, each giving its scopes.
* When none is met, the caller is anonymous, and the operation is handled. Wrong or expired credentials are not refused, as a caller without any would not be. Nothing is challenged or forbidden.
* A caller whom the host's default scheme signed in, with a scheme the operation does not name, is anonymous there, so that a service is told only of a sign-in the spec offers.
* In a [separated service](0136-let-a-host-separate-the-authentication-of-a-service.md), its own handlers are asked.
* `NoAuth` alone changes nothing: no scheme is tried and the caller is left as the host's middleware found them.
* It happens around the handler for Minimal API, and in an authorization filter for controllers, not in middleware. The route still has `AllowAnonymous`.

### Consequences

* Good, because `IRequestContext.User` is the caller, whatever the number of schemes and the host's default.
* Bad, because the host's own middleware, such as a rate limiter, sees the caller that the default scheme gives, as the operation's schemes are tried after it.
* Bad, because a caller whose token expired is served as anonymous without being told. A service that must tell them apart declares two operations.
* Bad, because a validator of API keys or passwords is now asked on these operations when a request has a credential for it.

### Confirmation

`test/dotnet/auth.Tests/OptionalSignInTests.cs` calls such operations with each scheme, none and a wrong one, in both styles, and `test/dotnet/separate.Tests` with a service's own handlers.

## Pros and Cons of the Options

### A policy that is always met

* Good, because ASP.NET Core then tries the schemes itself, before the host's later middleware.
* Bad, because it joins the callers of all schemes that succeed, so neither scopes nor schemes that are required together are judged.

### Document it

* Good, because nothing changes.
* Bad, because naming a scheme beside `NoAuth` would then mean nothing.
