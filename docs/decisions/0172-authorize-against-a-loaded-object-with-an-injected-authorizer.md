---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Authorize against a loaded object with an injected authorizer

## Context and Problem Statement

[ADR 0011](0011-add-authorization-decorators.md) left resource-based checks, such as "only the owner may edit", for later ([issue 54](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/54)). The decorators are judged before the service runs, by a generated policy ([ADR 0101](0101-judge-each-operation-with-one-generated-policy.md)), when no object is loaded. Where does the hook sit, and how does a service get the object to authorize against?

## Considered Options

* A service asks an injected `IResourceAuthorizer`, which evaluates a host policy against the object it passes
* Add `AuthorizeAsync` to `IRequestContext`
* A decorator naming the type to load, with a generated loader the host implements
* Generated code calls the service twice, once to load and once to act

## Decision Outcome

Chosen option: "A service asks an injected `IResourceAuthorizer`", because only the service knows how to load the object and which object a rule is about, and it already reaches the request by injection in both styles ([ADR 0064](0064-reach-the-request-through-an-injected-context.md)). `AuthorizeAsync(resource, policy, cancellationToken)` returns `true` when ASP.NET Core's `IAuthorizationService` succeeds for the caller, the resource and the named policy. The host writes the policy, with an `AuthorizationHandler<TRequirement, TResource>`, and the service returns the failure as a case of its result.

It is in `IRequestContext.cs` and registered by `AddRequestContext()`, so it exists wherever the request context does. It resolves `IAuthorizationService` on each call, so a host that declares no policy needs not register authorization. The policy is asked about the caller the operation signed in, as `http.User` holds it, because `IAuthorizationService` does not run the authentication schemes of a policy; one that names schemes throws, as the startup check refuses it for the policies the spec names. A policy that is not declared throws, as in ASP.NET Core; the startup check of [ADR 0133](0133-check-authorization-as-the-app-starts.md) covers the names the spec gives, not ones a service passes.

### Consequences

* Good, because it adds an interface and no generated route or decorator, so nothing existing changes and it works the same in minimal APIs and controllers.
* Good, because a test fakes the interface, which uses no ASP.NET Core type.
* Bad, because the policy name is a string in the service, which no startup check sees.
* Bad, because a spec type named `IResourceAuthorizer` is renamed in C#, as the name is reserved.
* Bad, because the rule runs inside the service, so the spec does not say that an operation needs it.

## Pros and Cons of the Options

### Add `AuthorizeAsync` to `IRequestContext`

* Good, because a service needs one dependency less.
* Bad, because a new member breaks every fake of `IRequestContext` that users wrote. A default interface method would not, but it could not reach `IAuthorizationService` without making the interface depend on ASP.NET Core, which it avoids.

### A decorator naming the type to load, with a generated loader

* Good, because the spec would say which operations are judged by the object.
* Bad, because it needs a loader per type and a rule for how an id becomes an object, and a service often loads more than one.

### Generated code calls the service twice

* Good, because the generated code would run the check.
* Bad, because it changes the service contract and loads the object twice.
