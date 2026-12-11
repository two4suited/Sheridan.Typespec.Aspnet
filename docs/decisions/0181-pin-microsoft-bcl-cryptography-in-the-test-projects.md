---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Pin Microsoft.Bcl.Cryptography in the test projects

## Context and Problem Statement

The pipeline warned `NU1903` for every test project: `Microsoft.Bcl.Cryptography` 10.0.2, which `Microsoft.AspNetCore.Authentication.JwtBearer` 11.0.0 brings in, has a known high severity vulnerability (GHSA-jhxf-6qff-p2jg). [ADR 0171](0171-pin-the-cryptography-package-of-the-jwt-bearer-reference.md) pinned version 11.0.1 in the generated project only. The shared `CompileCheck` project that the test projects reference still received 10.0.2.

## Considered Options

* Pin the package in `CompileCheck`, with the version in `Directory.Packages.props` ([ADR 0128](0128-keep-test-package-versions-in-one-file.md)).
* Turn on `CentralPackageTransitivePinningEnabled` in `Directory.Packages.props`.
* Suppress `NU1903`.
* Wait for a JwtBearer release that depends on the fixed version.

## Decision Outcome

Chosen option: "Pin the package in `CompileCheck`", because a direct reference outranks the transitive one, reaches every test project, and matches what ADR 0171 did for the generated project, so what is tested is what a new project gets.

### Consequences

* Good, because the audit stays on and warns for any later advisory.
* Bad, because there is one more pin to remove when JwtBearer depends on a fixed version. Remove it, and the pin of ADR 0171, then.

### Confirmation

`dotnet restore` of the test projects reports no `NU1903`.

## Pros and Cons of the Options

### Transitive pinning

* Good, because it needs no extra `PackageReference`.
* Bad, because it pins every transitive package of every test project, not only this one, and hides why the version is set.

### Suppress NU1903

* Bad, because it hides a real advisory and would hide the next one.

### Wait for JwtBearer

* Bad, because the warning stays in every pipeline run until then.
