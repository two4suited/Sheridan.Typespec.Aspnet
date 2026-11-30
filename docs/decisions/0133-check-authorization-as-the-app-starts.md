---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Check authorization as the app starts, however routes are mapped

## Context and Problem Statement

`Map<Name>Api()` checks the host's policies and default scheme. A host can serve the routes without it, with the public `Map<Group>Endpoints()` extensions, with `MapControllers()`, or from a `Startup` class, where `Map<Name>Api()` cannot be called. A missing policy or default scheme then fails only on a request, and a policy of the host that takes a generated policy's name, or chooses its own schemes, is not noticed and can let in callers the spec refuses ([issue 246](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/246)). How is that closed?

## Considered Options

* Check as the app starts, in every web host that calls `Add<Name>Api()`
* Check as the app starts, only when a generated route is mapped
* Check at the first request for a generated route
* Add each operation's requirement to its route, beside the policy
* Prevent mapping without `Map<Name>Api()`

## Decision Outcome

Chosen option: "Check as the app starts, in every web host that calls `Add<Name>Api()`", because it does not depend on how or when a route is mapped, and asks nothing new of a host that declares what the documentation already asks for.

* `Add<Name>Api()` registers an `IStartupFilter` of the generated project, when operations have policies.
* It runs the check after the host has set up its pipeline, and before a request is taken. The app does not start when the check fails.
* `Map<Name>Api()` still runs the check, so its callers are told as early as before.
* The default scheme is still asked of each call as well ([ADR 0103](0103-guard-every-generated-route.md)), as schemes can change while the app runs.

### Consequences

* Good, because a replaced policy stops the app in both styles, with `WebApplication` or a `Startup` class.
* Bad, because it breaks a host that did not call `Map<Name>Api()` and starts today with a fault the check finds, even in operations whose routes it does not map. Such a host declares every policy the spec names.
* Bad, because a host with its own policy provider has every policy asked for at startup, outside any request.
* Bad, because a server that captures startup errors, as IIS does in-process, starts and answers every request with an error rather than stopping.
* Bad, because a host that never calls `Add<Name>Api()` is not checked. It lacks the generated policies, so their routes fail on a request unless it declares policies of those names itself.

### Confirmation

The .NET tests of the `auth`, `closed` and `mixed` samples map the routes themselves and expect the app not to start, in both styles.

## Pros and Cons of the Options

### Check only when a generated route is mapped

* Good, because a host that maps no route, or only some, could be left alone.
* Bad, because it reads every endpoint at startup, including the host's own, and misses a route mapped after that.

### Check at the first request

* Good, because it sees only what is served.
* Bad, because the fault shows only when someone calls.

### Add each requirement to its route

* Good, because a replaced policy could not drop what the spec asks.
* Bad, because a policy that chooses schemes, or is missing, still shows only on a request, and the policies of [ADR 0101](0101-judge-each-operation-with-one-generated-policy.md) would be redesigned.

### Prevent mapping without `Map<Name>Api()`

* Good, because there would be one way to serve the API.
* Bad, because it takes away public methods that hosts call, and `MapControllers()` cannot be prevented.

## More Information

Proposed by the agent for [issue 246](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/246). An `IHostedService` would also run in hosts that serve no web requests, and before a `Startup` class has set up its pipeline, so a startup filter was used.
