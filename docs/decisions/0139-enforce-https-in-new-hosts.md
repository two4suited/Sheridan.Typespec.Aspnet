---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Enforce HTTPS in new hosts outside development

## Context and Problem Statement

API keys, Basic passwords and tokens must travel only over HTTPS, but nothing generated asks for it ([ADR 0099](0099-judge-keys-and-passwords-with-a-validator-per-scheme.md) leaves it to the application). Should the emitter enforce it, and where, given that some apps sit behind a proxy that ends HTTPS and calls them over HTTP?

## Considered Options

* The scaffolded host redirects to HTTPS and sends HSTS outside development, with a setting to turn it off
* The scaffolded host refuses HTTP with `400`
* The generated library enforces HTTPS in `Use<Name>Api()`
* Only document that the application must require HTTPS

## Decision Outcome

Chosen option: "The scaffolded host redirects to HTTPS and sends HSTS outside development, with a setting to turn it off", because a new host then starts with ASP.NET Core's usual protection, local runs work as before, and how the app is deployed stays the developer's choice in a file that is theirs.

* `Program.cs` calls `UseHsts()` and `UseHttpsRedirection()` before `Use<Name>Api()`, when the environment is not Development and the `EnforceHttps` setting is not `false`.
* `appsettings.json` holds `"EnforceHttps": true`. A host behind a proxy that handles HTTPS sets it to `false`, or keeps it and reads forwarded headers from that proxy.
* The generated library does not refuse HTTP. Existing hosts are not changed; the [HTTPS page](../../website/src/content/docs/https.md) gives their steps.
* ASP.NET Core's defaults are kept: a `307` redirect and 30 days of HSTS.

### Consequences

* Good, because browsers and clients that follow redirects end up on HTTPS.
* Good, because both styles get the same host, and a deployment can turn the rule off without changing code.
* Bad, because a redirect comes after the caller has already sent its credential. Microsoft advises that an API not listen on HTTP, or answer `400`; the page says so.
* Bad, because without a known HTTPS port ASP.NET Core only logs a warning and answers over HTTP, as it does for a container that listens on HTTP alone.
* Bad, because behind a proxy, a known HTTPS port without forwarded headers redirects for ever.
* Bad, because responses made for errors lose the HSTS header, as the generated library clears them.
* Bad, because the [host rule](../architecture.md#boundary-between-generated-and-developer-code) of keeping the pipeline in generated extensions has an exception, and only new hosts gain from it.
* Neutral, because a new host behaves differently from an earlier one outside development. This is not a major change under [ADR 0124](0124-promise-compatibility-from-1-0.md), and is listed as breaking in the release notes.

### Confirmation

`test/scaffold.test.ts` checks what is written for both styles. The tests of the `widgets` sample call its scaffolded host in several environments and check the redirect, the header and the setting.

## Pros and Cons of the Options

### The scaffolded host redirects and sends HSTS

* Good, because it is what ASP.NET Core's web templates do, which developers know.
* Bad, because it protects an API less than not listening on HTTP.

### The scaffolded host refuses HTTP

* Good, because a client that uses HTTP finds out at once.
* Bad, because every host without HTTPS configured would refuse all requests outside development.
* Bad, because ASP.NET Core has no middleware for it, so the host would hold code of ours that is never updated.

### The generated library enforces HTTPS

* Good, because existing hosts would be protected by compiling again.
* Bad, because it would break deployments behind a proxy on an upgrade, and take the choice out of the developer's files.

### Only document it

* Good, because nothing changes.
* Bad, because a new host stays open to HTTP unless its developer reads and acts.

## More Information

Decided by the owner for [issue 245](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/245). The `EnforceHttps` setting and the defaults were proposed by the agent. See [Enforce HTTPS in ASP.NET Core](https://learn.microsoft.com/aspnet/core/security/enforcing-ssl) and [proxy servers and load balancers](https://learn.microsoft.com/aspnet/core/host-and-deploy/proxy-load-balancer).
