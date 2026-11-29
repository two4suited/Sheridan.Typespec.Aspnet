---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Send the version as the spec declares, or in the path

## Context and Problem Statement

`@typespec/versioning` says which versions a service has, but not how a request says which one it is for. How does a generated server choose the version of a request?

## Considered Options

* As the spec declares, and otherwise at the start of the path
* Only as the spec declares
* With the `Asp.Versioning` packages

## Decision Outcome

Chosen option: "As the spec declares, and otherwise at the start of the path", because the owner chose it. It adds no package, and every versioned spec can be served.

A spec declares how the version is sent with the version enum itself:

* A query parameter or header of that type. It must be required, and a request is routed by its value, also where only one version has the route.
* A path parameter of that type, or a variable of the `@server` path. The value becomes part of the route, and the service takes no input for a path parameter.

An operation with none of these starts its route with the version's value, after the server path: `/v1/widgets`.

### Consequences

* Good, because a spec that says how versions are sent is served that way.
* Good, because nothing new is installed.
* Bad, because a spec that says nothing is served at routes its OpenAPI does not show.
* Bad, because a request naming no known version gets a plain 404, not a message about versions.
* Bad, because a parameter typed `string`, such as many `api-version` parameters, is an ordinary input and does not choose the version.

### Confirmation

`samples/versioning` and `test/dotnet/versioning.Tests` call a server of two versions in both styles.

## Pros and Cons of the Options

### Only as the spec declares

* Good, because the server never differs from the spec.
* Bad, because a versioned spec without a version parameter could not be generated.

### With the `Asp.Versioning` packages

* Good, because it is widely used and offers version reporting and sunset policies.
* Bad, because its packages target .NET 10, and `Asp.Versioning.OpenApi` 10.2.3 requires `Microsoft.OpenApi` below 3.0, while the .NET 11 OpenAPI package requires 3.11 or later.

## More Information

The owner chose from the options offered. Package facts were read from NuGet on 2026-11-29. Implements [issue 44](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/44), after [ADR 0020](0020-shape-service-interfaces-per-api-version.md).
