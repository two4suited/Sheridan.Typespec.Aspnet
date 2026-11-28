---
status: superseded by 0059
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Version releases semantically

## Context and Problem Statement

Releases are created from tags. How are versions and tags written?

## Considered Options

* Semantic Versioning with `vX.Y.Z` tags
* Date-based versions

## Decision Outcome

Chosen option: "Semantic Versioning with `vX.Y.Z` tags", because users can tell whether an update may break them.

### Consequences

* Good, because a label such as `-alpha.1` marks a pre-release.
* Neutral, because before 1.0 a breaking change raises the middle number.

### Confirmation

The release workflow rejects other tag forms. Added by [issue 60](https://github.com/two4suited/openapi.gen.serverside/issues/60).

## Pros and Cons of the Options

### Semantic Versioning with `vX.Y.Z` tags

* Good, because it is widely understood and npm tooling follows it.
* Bad, because breaking changes need judgement.

### Date-based versions

* Good, because no judgement is needed.
* Bad, because a version says nothing about compatibility, and npm ranges rely on that.

## More Information

The agent proposed this. The owner accepted it on 2026-11-27.
