---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Let a host separate the authentication of a service

## Context and Problem Statement

The generated project adds one handler for each scheme name of a spec ([ADR 0098](0098-configure-jwt-bearer-from-the-frameworks-sections.md), [ADR 0099](0099-judge-keys-and-passwords-with-a-validator-per-scheme.md)). Services of one spec that name a scheme alike therefore share its handler, settings and validator, so a credential accepted by one is accepted by the other ([issue 244](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/244)). May they be told apart, and how?

## Considered Options

* Let a host separate a service, sharing until it does
* Separate every service by default
* Separate a service when the host registers a handler named after it
* Choose the separated services with an emitter option
* Keep sharing, and record it

## Decision Outcome

Chosen option: "Let a host separate a service, sharing until it does", because each service can then be configured separately while existing hosts behave as before.

* Where two or more services name a scheme alike, the generated project has `Separate<Name>Authentication("<service namespace>")`.
* The service then gets a handler of its own for each scheme it shares, named `<service namespace>.<scheme>`, and its policies ask those. A scheme only it names stays as it is.
* A bearer handler is configured from `Authentication:Schemes:<service namespace>.<scheme>`. An API key or Basic handler asks the validator registered with the handler's name as its key.
* A separated handler never falls back to the shared one. `Map<Name>Api()` fails when its tokens or validator are not configured. As [ADR 0134](0134-leave-other-startup-checks-with-mapping.md) decides for these checks, they do not run in a host that maps the routes itself: its unconfigured handler refuses every token, and a call needing the missing validator fails.
* A name that no sharing service has throws at once. Asking twice changes nothing, and the call may come before or after `Add<Name>Api()`.
* The versions of a versioned service are one service.
* Operations that declare no way to sign in still use the host's default scheme.
* The shared handlers stay, and `Map<Name>Api()` still checks them, so a host that separates every service must configure them too, or leave one service on them.

### Consequences

* Good, because a host that changes nothing behaves as before.
* Good, because a mistaken name stops the host, and a missing setting or validator lets no caller in rather than sharing silently.
* Bad, because sharing remains the default, and a developer has to know to separate services.
* Bad, because two services given the same authority, audience or validator accept the same credentials, which nothing checks.
* Bad, because a key or Basic validator of a separated service is registered in another way than the shared one.

### Confirmation

`test/dotnet/separate.Tests` shows, in both styles, that a token, key and password accepted by one service are refused by another once it is separated.

## Pros and Cons of the Options

### Separate every service by default

* Good, because it is safe without the host doing anything.
* Bad, because every existing host of such a spec would have to change its settings and validators.

### Separate a service when the host registers a handler named after it

* Good, because nothing new is generated for a host to call.
* Bad, because a misspelled name would leave the service on the shared handler without a word.

### Choose the separated services with an emitter option

* Good, because the generated code could have a validator interface for each.
* Bad, because who a host trusts would be decided when the spec is compiled.

### Keep sharing, and record it

* Good, because nothing changes.
* Bad, because services that trust different callers would need a spec that names their schemes apart.

## More Information

The owner chose that each service can be configured separately, keeping the behaviour of existing hosts where possible. The agent proposed the shape of it.
