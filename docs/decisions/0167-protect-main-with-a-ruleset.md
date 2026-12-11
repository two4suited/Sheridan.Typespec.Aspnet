---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Protect main with a ruleset

## Context and Problem Statement

`main` has no protection: anyone with write access, an agent session included, can push to it, force-push it or delete it. Every change already goes through a pull request ([CONTRIBUTING](https://github.com/two4suited/Sheridan.Typespec.Aspnet/blob/main/CONTRIBUTING.md#pull-requests)), but nothing enforces it. A stable tag pushed from `main` publishes to npm ([ADR 0069](0069-publish-releases-to-npm.md)), so a rewritten `main` is costly. What should protect it?

## Considered Options

* A repository ruleset: pull request required, no force-push, no deletion, no required checks
* The same ruleset with the CI jobs required to pass
* Classic branch protection
* No protection, relying on the workflow

## Pros and Cons of the Options

### The ruleset without required checks (chosen)

* Good: enforces the pull request workflow already followed, and keeps [ADR 0084](0084-merge-without-waiting-for-checks.md).
* Bad: a failing check does not block a merge.

### The same ruleset with the CI jobs required

* Good: a failing check blocks the merge.
* Bad: a pending check blocks it too, which stalls sessions for several minutes after each push, the problem ADR 0084 solved.

### Classic branch protection

* Good: long established.
* Bad: configured only in the settings page, so it cannot be reviewed in a pull request.

### No protection, relying on the workflow

* Good: nothing to maintain.
* Bad: a mistaken push, force-push or deletion of `main` is possible, by a person or a session, and a rewritten `main` can reach a release.

## Decision Outcome

Chosen option: "A repository ruleset: pull request required, no force-push, no deletion, no required checks", because it enforces the workflow already followed without changing it.

* Rulesets are the current GitHub mechanism, can be stored in the repository as JSON (`.github/rulesets/main.json`), and can be reviewed like code. Classic protection is configured only in the settings page.
* Required checks are left out because [ADR 0084](0084-merge-without-waiting-for-checks.md) merges once GitHub reports the pull request able to merge, without waiting for checks still running. A required check blocks until it finishes. A failed check is still dealt with by the workflow, which fixes `main` before anything else is merged or released.
* No approving review is required: the repository has one owner, and the review is the Opus review posted on the pull request ([ADR 0052](0052-post-review-findings-with-their-solutions.md)), which GitHub cannot enforce.
* Extra approval for unattributed changes is off. It has no effect while no approval is required, and the file records it so that it matches the live ruleset.
* Linear history is not required, as pull requests are merged with merge commits.
* Repository admins may bypass the rule only through a pull request, so the owner is never locked out but cannot push directly by accident.
* No workflow pushes to `main`, so none needs a bypass. Release tags are not covered by this ruleset.

The ruleset is applied with:

```bash
gh api repos/two4suited/Sheridan.Typespec.Aspnet/rulesets --input .github/rulesets/main.json
```

Changing it later means editing the file and updating the ruleset with `PUT .../rulesets/<id>`.

### Consequences

* Good: nothing reaches `main` except through a pull request, and its history cannot be rewritten or deleted.
* Good: the rule is recorded in the repository.
* Bad: a broken `main` is not prevented by the ruleset, only by the workflow.
* Bad: release tags (`v*`) are not protected, and anyone with write access can push, move or delete one. The release workflow refuses tags not on `main`, which softens this; a tag ruleset can be added when needed.
* Bad: the file does not apply itself; changing it does nothing until the API call is made.
