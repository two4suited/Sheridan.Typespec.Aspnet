---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Report a version warning once, and keep the plain 404 for an unknown version

## Context and Problem Statement

In a versioned service every type is copied for each version ([ADR 0106](0106-copy-every-type-and-document-for-each-version.md)), so a warning about a type could repeat for each copy. A request naming no known version also gets a plain 404 ([ADR 0105](0105-send-versions-as-the-spec-declares-or-in-the-path.md)) ([issue 249](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/249)). Should either change?

## Considered Options

* Report each warning once, and keep the plain 404
* Report each warning once, and answer an unknown version with a problem that names it
* Keep both as they were

## Decision Outcome

Chosen option: "Report each warning once, and keep the plain 404", because the owner chose it.

Every warning about a type is now reported once for its place in the spec, however many versions copy it. Only `default-not-applied` still repeated; the others already used one report for each place.

An unknown version stays a plain 404. A route is chosen by the version in its path or by the request selector, which can only leave a route unmatched; a problem would need a route of its own for every unknown value, in both styles, for a message a client can read from the OpenAPI document. This does not supersede ADR 0105, whose consequence stands.

### Consequences

* Good, because a spec author sees one warning for one place.
* Good, because the generated server stays as small as it was.
* Bad, because a client that sends an unknown version is not told which versions exist.

### Confirmation

`test/models-render.test.ts` compiles a versioned spec with a default that cannot be written and expects one warning.

## Pros and Cons of the Options

### Report each warning once, and answer an unknown version with a problem that names it

* Good, because the cause is named.
* Bad, because it adds generated routing code in both styles and a route that the OpenAPI document does not show.

### Keep both as they were

* Bad, because the same warning is shown several times.

## More Information

The owner chose from the options offered on 2026-12-11.
