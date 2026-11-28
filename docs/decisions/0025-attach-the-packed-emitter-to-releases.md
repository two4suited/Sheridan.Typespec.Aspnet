---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Attach the packed emitter to each release

## Context and Problem Statement

Nothing is published to a package registry. How do users install a release?

## Considered Options

* Attach the `npm pack` tarball to the GitHub release
* Release notes only

## Decision Outcome

Chosen option: "Attach the `npm pack` tarball to the GitHub release", because the owner chose it.

### Consequences

* Good, because installing needs no registry.

### Confirmation

Implemented by [issue 60](https://github.com/two4suited/openapi.gen.serverside/issues/60).

## Pros and Cons of the Options

### Attach the `npm pack` tarball to the GitHub release

* Good, because users can install a release directly.
* Bad, because a private repository requires access to download it.

### Release notes only

* Good, because the release is simplest.
* Bad, because users must clone and build.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
