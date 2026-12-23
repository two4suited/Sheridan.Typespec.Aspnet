---
status: accepted
date: 2026-12-22
decision-makers: the owner
---

# Run the owner's checks locally, not on GitHub Actions

## Context and Problem Statement

The owner is the only regular contributor and would rather run checks locally than use Actions minutes. Pull request CI, CI on `main` and the samples run after a merge ([0189](0189-run-the-samples-after-a-merge.md)) used most of them. Others may still open pull requests, and Dependabot does.

## Considered Options

* Skip the jobs for the owner's pull requests only
* Remove the pull request triggers
* Keep everything on Actions

## Decision Outcome

Chosen option: "Skip the jobs for the owner's pull requests only", because the owner asked for a different workflow for themselves than for others.

* Each job of `ci.yml` has an `if` that skips it when the pull request's author is the repository owner. Claude sessions open pull requests as the owner, so theirs are skipped too.
* For those, `scripts/check.sh` runs what CI ran, before merging. `scripts/check.sh --samples` also runs `compile:samples` and `conformance:serve`, when [CONTRIBUTING](../../CONTRIBUTING.md#pull-requests) asks for them. The pull request says whether they passed.
* Pushes to `main` run neither CI nor the samples. `ci.yml` and `samples.yml` can be started by hand.
* The release workflow still runs every check before publishing except the build of the documentation site.

This supersedes 0189, and the statement in [0084](0084-merge-without-waiting-for-checks.md) that CI on `main` is checked after a merge.

### Consequences

* Good, because the owner's work uses minutes only to release and to deploy the site.
* Good, because pull requests from others are checked as before.
* Bad, because nothing catches a skipped local run before a release.
