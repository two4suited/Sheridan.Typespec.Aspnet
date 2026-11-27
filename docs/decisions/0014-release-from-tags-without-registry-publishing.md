---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Create GitHub releases from tags, without publishing packages

## Context and Problem Statement

How is the project released?

## Considered Options

* Tag creates a GitHub release with reviewed notes
* Also publish to a package registry

## Decision Outcome

Chosen option: "Tag creates a GitHub release with reviewed notes", because the owner wants only a release and release notes for now.

### Consequences

* Good, because release notes are reviewed with Opus in a pull request and merged before tagging.
* Neutral, because the owner said NuGet; this record also leaves out npm, where an emitter would normally be published.
* Bad, because how users install from a private repository still needs an answer.

### Confirmation

Covered by [issue 59](https://github.com/two4suited/openapi.gen.serverside/issues/59), [issue 60](https://github.com/two4suited/openapi.gen.serverside/issues/60), [issue 53](https://github.com/two4suited/openapi.gen.serverside/issues/53).

## Pros and Cons of the Options

### Tag creates a GitHub release with reviewed notes

* Good, because releasing is simple.
* Bad, because users cannot install from a package registry.

### Also publish to a package registry

* Good, because installation is familiar.
* Bad, because it is not wanted for now.
