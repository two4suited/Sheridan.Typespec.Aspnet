---
status: accepted
date: 2026-12-11
---

# Pin Microsoft.Bcl.Cryptography in the test projects

## Context and problem statement

The pipeline warned `NU1903` for every test project: `Microsoft.Bcl.Cryptography` 10.0.2, which `Microsoft.AspNetCore.Authentication.JwtBearer` 11.0.0 brings in, has a known high severity vulnerability. The project generated for JWT bearer already pins version 11.0.1; the shared `CompileCheck` project that the test projects reference did not.

## Considered options

* Pin the package in `CompileCheck`, with the version in `Directory.Packages.props`.
* Suppress `NU1903`.
* Wait for a JwtBearer release that depends on the fixed version.

## Decision outcome

Pin the package in `CompileCheck`. A direct reference outranks the transitive one, so the fix reaches every test project, and the warning stays visible for any later advisory. Remove the pin when JwtBearer depends on a fixed version.
