---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Pin the cryptography package of the JWT bearer reference

## Context and Problem Statement

The `v1.6.0` release workflow failed building the `auth` and `auth-mocks` samples with `NU1903`. A new advisory, [GHSA-jhxf-6qff-p2jg](https://github.com/advisories/GHSA-jhxf-6qff-p2jg), marks `Microsoft.Bcl.Cryptography` 10.0.0 to 10.0.15, and 11.0.0, as vulnerable. `Microsoft.AspNetCore.Authentication.JwtBearer` 11.0.0 reaches it through `Microsoft.IdentityModel.Tokens` 8.19.2, which depends on `Microsoft.Bcl.Cryptography` 10.0.2. The samples build with warnings as errors, which makes `NU1903` an error. CI does not build the samples ([ADR 0111](0111-run-the-samples-locally-not-in-pull-request-ci.md)), so only the release workflow found it. The generated project is the user's too, so a server that uses a bearer scheme gets the same warning, and fails the same way where its build treats warnings as errors. How is it fixed?

## Considered Options

* Reference `Microsoft.Bcl.Cryptography` 11.0.1 in the generated project that references JWT bearer
* Suppress the advisory with `NuGetAuditSuppress`, or turn `NuGetAudit` off
* Wait for a `Microsoft.IdentityModel.Tokens` that needs a patched version

## Decision Outcome

Chosen option: "Reference `Microsoft.Bcl.Cryptography` 11.0.1", because it removes the vulnerable package from every generated server that uses JWT bearer, and keeps the audit on.

### Consequences

* Good, because the samples build again, and so does a user's project generated from a spec with bearer authentication.
* Good, because the audit still reports other advisories.
* Bad, because the package is only part of the advisory: the runtime and `System.Text.Json` of 11.0.0 are listed too, so a server should also run on .NET 11.0.1 or later.
* Bad, because the version is ours to raise until `Microsoft.IdentityModel.Tokens` asks for a patched one. A project that references the package itself at a lower version gets the error `NU1605`, and must raise it.

### Confirmation

`npm run compile:samples` builds `auth` and `auth-mocks`.

## Pros and Cons of the Options

### Reference 11.0.1

* Good, because nothing vulnerable is restored.
* Bad, because one more reference to keep current.

### Suppress the advisory

* Good, because it is one line.
* Bad, because a server generated from the emitter would ship a package with a known vulnerability, and the same advisory could be hidden for good.

### Wait

* Good, because nothing changes here.
* Bad, because the release cannot be built until then.
