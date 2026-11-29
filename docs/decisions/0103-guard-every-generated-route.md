---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Guard every generated route, and say so where anyone may call

## Context and Problem Statement

[ADR 0101](0101-judge-each-operation-with-one-generated-policy.md) generates a policy for each operation. How do the routes of both styles come under them ([issue 42](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/42)), without a way for one to be left open by accident?

## Considered Options

* Mark each route, with its policy or as anonymous
* Mark protected routes only
* Require sign-in on the whole group or controller, and open single routes

## Decision Outcome

Chosen option: "Mark each route, with its policy or as anonymous", because what a route asks is then read on the route itself, and a fallback policy of the host cannot close what the spec leaves open.

* A Minimal API route gets `RequireAuthorization(<policy>)` or `AllowAnonymous()`; a controller action gets `[Authorize(Policy = <policy>)]` or `[AllowAnonymous]`. The emitter fails rather than write an operation that is not anonymous without a policy.
* `Use<Name>Api()` calls `UseAuthentication()` and then `UseAuthorization()`.
* Controllers no longer carry `[SkipStatusCodePages]`, which would leave a `401` or `403` without a body. A generated resource filter, which runs after authorization, turns status code pages off instead, as the group's filter does for Minimal APIs.
* An operation with no way to sign in declared is judged by the default scheme. The app does not start unless there is a default scheme to authenticate and to challenge with ([ADR 0097](0097-fail-startup-without-an-authentication-scheme.md)), and the message lists the operations. A scheme the generated code adds for other operations counts only when the host names it as the default: ASP.NET Core would otherwise take a sole one, and accept, say, an API key meant for one interface everywhere the spec says nothing. The same is asked at each call, for a host that serves the routes without `Map<Name>Api()`.
* The samples that test other features say `@useAuth(NoAuth)`. The new `closed` sample declares nothing, and `mixed` declares a scheme for some operations only.

### Consequences

* Good, because both styles answer the same, tested by one set of requests.
* Bad, because every spec without `@useAuth` stops accepting anonymous calls ([ADR 0095](0095-require-sign-in-by-default.md)).
* Bad, because `UseCors()` has to be called before `Use<Name>Api()`, which the host has to know.

### Confirmation

The .NET tests of the `auth` and `closed` samples ask for `401`, `403` and success in both styles.

## Pros and Cons of the Options

### Mark protected routes only

* Good, because less is generated.
* Bad, because a fallback policy of the host would close routes the spec opens.

### Require sign-in on the whole group or controller, and open single routes

* Good, because a route added to the group is protected.
* Bad, because ASP.NET Core adds the group's policy to the route's own, and what a route asks is spread over two places.

## More Information

Proposed by the agent. The warning of [ADR 0096](0096-warn-that-requirements-are-not-enforced-yet.md) is removed, as it said. The owner accepted it on 2026-11-29.
