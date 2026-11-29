---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Configure JWT bearer schemes from ASP.NET Core's own sections

## Context and Problem Statement

Bearer, OAuth2 and OpenID Connect authentication is checked with `AddJwtBearer` ([issue 38](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/38)). Whose tokens to accept differs between environments, and host files are written once. Where is it configured?

## Considered Options

* `Authentication:Schemes:<name>`, which ASP.NET Core reads, with one handler for each scheme
* A section of the generator's own
* Values taken from the spec, such as the OpenID Connect address

## Decision Outcome

Chosen option: "`Authentication:Schemes:<name>`, which ASP.NET Core reads, with one handler for each scheme", because it is what `dotnet user-jwts` and the framework's documentation use, and no generated code reads settings.

* Each bearer, OAuth2 and OpenID Connect scheme of the spec is a handler named after it.
* `Map<Name>Api()` fails, naming the section, when a handler has no source of signing keys. A host may configure one in code instead.
* A new host's `appsettings.json` has an empty section for each scheme. For an existing host without one, the compile warns with `host-authentication-missing`.
* No address from the spec is used, and no key or secret is generated.

### Consequences

* Good, because the same settings work for any tool that knows ASP.NET Core.
* Bad, because the OpenID Connect address of the spec must be repeated in configuration.
* Bad, because the warning looks only at the settings files, not at environment variables or user secrets.
* Bad, because issuer and audience checking follow the framework's defaults: a handler with no audience configured refuses every token.

## Pros and Cons of the Options

### A section of the generator's own

* Good, because it could be shaped for the spec.
* Bad, because generated code would bind settings the framework already binds.

### Values taken from the spec

* Good, because less is configured.
* Bad, because the address in a spec is often not the one a given environment trusts.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-29.
