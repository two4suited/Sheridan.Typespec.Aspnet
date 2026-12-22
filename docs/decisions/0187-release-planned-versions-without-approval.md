---
status: accepted
date: 2026-12-22
decision-makers: Brian Sheridan
---

# Release planned versions without asking the owner

## Context and Problem Statement

Every release needed the owner's approval, as [0186](0186-plan-versions-in-triage.md) and `AGENTS.md` said. The owner said that releases may be made and that they do not want to be in the loop. Which releases still wait for the owner?

## Considered Options

* Only major versions and pre-releases
* No release at all
* Every release, as before

## Decision Outcome

Chosen option: "Only major versions and pre-releases", because a planned minor or patch version holds nothing the owner still has to decide, while a major version breaks projects that use the emitter.

* A minor or patch version is released when it is ready: every issue with its label is closed, and the documentation is checked as `AGENTS.md` says. The release pull request, its review and the release workflow stay as they are.
* The owner is told afterwards what was released.
* A major version needs the owner's approval. Triage already asks before planning one.
* Alphas and other pre-releases are made only when the owner asks ([0102](0102-release-alphas-only-when-asked.md)), and are never published to npm.
* Deleting alpha releases still needs the owner's confirmation.

This replaces the statements in 0186, [0147](0147-plan-releases-with-version-labels.md) and [0168](0168-do-the-pull-request-workflow-without-asking.md) that a release needs the owner's approval.

### Consequences

* Good, because a finished version reaches users without waiting.
* Bad, because a version on npm cannot be replaced, so a mistake is corrected with another patch.

### Confirmation

[AGENTS.md](../../AGENTS.md#releases) and the [release process](../releases/README.md#when-to-release) state the rule.

## More Information

The owner said on 2026-12-22: "It is ok to do releases, I don't really want to be in the loop". The agent chose to keep asking for major versions and pre-releases, and drafted the options.
