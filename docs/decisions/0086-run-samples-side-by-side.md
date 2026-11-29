---
status: superseded by [0111](0111-run-the-samples-locally-not-in-pull-request-ci.md)
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Run the samples side by side

## Context and Problem Statement

`npm run compile:samples` built and tested each sample in turn, and was the slowest step before a push and in a pull request's CI. Should it run on pull requests, and how can it take less time?

## Considered Options

* Keep it on pull requests, run samples side by side and let one be named
* Keep it on pull requests, and stop running it locally
* Stop running it on pull requests

## Decision Outcome

Chosen option: "Keep it on pull requests, run samples side by side and let one be named", because it is the only step that builds and tests the generated C#, and, since pull requests merge without waiting for CI ([0084](0084-merge-without-waiting-for-checks.md)), the local run is the check sure to finish first.

Each run copies the .NET test projects to a folder of its own, as a build writes beside its project. By default a third as many samples run at once as there are processors, and at least two.

### Consequences

* Good, because a full run on an 18-processor machine fell from 62 to 21 seconds.
* Good, because one sample can be checked in a few seconds while working.
* Bad, because output is printed when a sample finishes, not as it runs; only its start is said at once.
* Bad, because every run restores its copy of the test projects again.
* Neutral, because after a failure, samples already running still finish.

### Confirmation

CI runs every sample on each pull request.

## Pros and Cons of the Options

### Run samples side by side

* Good, because the same checks take less time.
* Bad, because the script is more involved.

### Stop running it locally

* Good, because nothing changes in the script.
* Bad, because a failure may be found only after the merge.

### Stop running it on pull requests

* Good, because CI finishes sooner.
* Bad, because generated C# is then checked only by hand and at release.

## More Information

The owner chose this on 2026-11-28.
