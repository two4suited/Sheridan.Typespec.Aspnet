---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Keep the plain 404 for an unknown version

## Context and Problem Statement

A request naming no known version gets a plain 404, not a message about versions, a consequence of [ADR 0105](0105-send-versions-as-the-spec-declares-or-in-the-path.md) ([issue 249](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/249)). Should the server answer with a problem naming the cause?

## Considered Options

* Keep the plain 404
* Answer an unknown version with a problem that names it and the known versions

## Decision Outcome

Chosen option: "Keep the plain 404", because the owner chose it. A route is chosen by the version in its path or by the request selector, which can only leave a route unmatched; a problem would need a route of its own for every unknown value, in both styles, for a message a client can read from the OpenAPI document. This does not supersede ADR 0105, whose consequence stands.

### Consequences

* Good, because the generated server stays as small as it was.
* Bad, because a client that sends an unknown version is not told which versions exist.

## Pros and Cons of the Options

### Answer an unknown version with a problem that names it

* Good, because the cause is named.
* Bad, because it adds generated routing code in both styles and a route that the OpenAPI document does not show.

## More Information

The owner chose from the options offered on 2026-12-11.
