---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Release alphas only when the owner asks

## Context and Problem Statement

[ADR 0049](0049-release-an-alpha-after-each-issue.md) makes an alpha release after each issue that changes the emitter. Each runs the release workflow, besides the checks of the pull request and of `main`. How often are alphas made?

## Considered Options

* Only when the owner asks
* One at the end of each milestone
* After each issue, as before

## Decision Outcome

Chosen option: "Only when the owner asks", because a release for each issue runs too much CI.

* An issue's pull request changes neither the version nor the release notes. It says what is breaking, so that the milestone's notes can be written from the pull requests.
* The milestone is released as before ([ADR 0059](0059-release-each-milestone-as-a-minor-version.md)), with notes covering every change since the last release.

### Consequences

* Good, because there are far fewer release runs.
* Bad, because a change cannot be tried from a release until the milestone ends, unless asked for.
* Bad, because the notes are written and reviewed in one go at the end.

### Confirmation

[AGENTS.md](../../AGENTS.md#releases) states the rule. This supersedes 0049.

## Pros and Cons of the Options

### One at the end of each milestone

* Good, because the whole milestone could be tried before its release.
* Bad, because the release itself follows at once.

### After each issue, as before

* Good, because every change can be tried at once.
* Bad, because there are many releases.

## More Information

The owner asked on 2026-11-29 for no more alpha releases for each issue, to run less CI. The agent drafted the options and where the notes come from.
