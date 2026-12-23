---
status: superseded by 0191
date: 2026-12-22
decision-makers: Claude, for the owner
---

# Run the samples after a merge, outside pull request CI

## Context and Problem Statement

Pull request CI never builds or serves generated C#: the samples ([0111](0111-run-the-samples-locally-not-in-pull-request-ci.md)) and the served scenarios ([0113](0113-test-conformance-with-spector.md)) run locally and at release. If a local run is skipped, a fault in the generated authentication, multipart or streaming code reaches `main`, and nobody learns of it until a release ([issue 346](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/346)). What catches a skipped run sooner?

## Considered Options

* A workflow of its own that runs all of them after a merge
* All of them on pull requests again
* A few samples on pull requests
* Nothing before a release, as now

## Decision Outcome

Chosen option: "A workflow of its own that runs all of them after a merge", because it leaves the owner's decision in 0111 standing, that CI must not take that long, and still finds a fault within minutes of the merge that brought it.

* `.github/workflows/samples.yml` runs `npm run compile:samples` and `npm run conformance:serve`, side by side, on a push to `main` that changes what they could be affected by. It can be started by hand on a branch.
* Local runs stay required before each push, and the pull request says whether they passed. The workflow is there for when that did not happen.
* After a merge, its run is checked with that of CI, and a failure is fixed before anything else is merged or released.
* When merges follow each other closely, a run that waits is replaced by that of the last one, which holds the earlier changes too. CI itself is quick, and has a run for each commit.
* The release workflow keeps running them, as a tag can be on any commit of `main`.

This replaces the statements of 0111 and 0113 that CI runs them only for a release, that only the release workflow compiles generated output and that nothing automatic does until a release. Their other rules stand.

### Consequences

* Good, because generated C# is built, tested and served on Linux after every merge that could break it.
* Good, because CI on pull requests stays as quick as it was, and still needs no .NET SDK.
* Bad, because a fault is still found after the merge and not before it, and with several merges in one run it must be traced to one of them.
* Bad, because such a merge uses some 20 more minutes of runner time.

### Confirmation

The [workflow](../../.github/workflows/samples.yml) runs on `main`, and `AGENTS.md` says to check it.

## Pros and Cons of the Options

### All of them on pull requests again

* Good, because no fault reaches `main` unseen.
* Bad, because the owner found it far too long, and as pull requests merge without waiting for checks ([0084](0084-merge-without-waiting-for-checks.md)), most would be merged before it finished.

### A few samples on pull requests

* Good, because it is quicker.
* Bad, because a fault in what the others test is still missed, and choosing them is one more list to keep.

### Nothing before a release, as now

* Good, because it needs no runner time.
* Bad, because the fault stops a release, long after the change that caused it.
