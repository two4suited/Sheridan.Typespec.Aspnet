---
status: accepted
date: 2026-12-22
decision-makers: Brian Sheridan
---

# Release a ready version without asking

## Context and Problem Statement

[ADR 0168](0168-do-the-pull-request-workflow-without-asking.md) lets the agent merge pull requests without asking, but leaves a release and its tag to the owner. A version whose issues are all closed then waits for a reply. Who decides that it is released?

## Considered Options

* The agent releases a version when it is ready, and tells the owner afterwards
* The agent asks before each release

## Decision Outcome

Chosen option: "The agent releases a version when it is ready, and tells the owner afterwards", because the owner does not want to be asked. A version is ready when every issue with its label is closed, the documentation is checked and `main` passes, as [AGENTS.md](../../AGENTS.md) describes. The release pull request is still reviewed.

An alpha is still made only when the owner asks for one ([ADR 0102](0102-release-alphas-only-when-asked.md)), and alpha releases are still deleted only with the owner's confirmation. This supersedes the part of ADR 0168 that leaves a release and a tag to the owner.

### Consequences

* Good, because a finished version reaches npm at once.
* Bad, because a published version cannot be replaced, and nobody but the reviewer has read its notes before that. A mistake needs a patch release.

## More Information

The owner said on 2026-12-22: "It is ok to do releases, I don't really want to be in the loop." The agent drafted the options and what stays with the owner.
