---
status: accepted
date: 2026-12-06
decision-makers: Brian Sheridan
---

# Triage the issues planned for no version

## Context and Problem Statement

After `v1.5.0` was planned, eleven open issues carried the `backlog` label ([0146](0146-label-unplanned-issues-instead-of-a-backlog-milestone.md)). Which are planned for a version, and which stay unplanned?

## Considered Options

* Plan the issues with a clear "done when" for `v1.6.0` and keep the rest in the backlog, with their missing "done when" written
* Plan every backlog issue for a version
* Leave them all in the backlog

## Decision Outcome

Chosen option: "Plan the issues with a clear "done when" for `v1.6.0` and keep the rest in the backlog, with their missing "done when" written", because the issues planned are small and well scoped (or, for 194, one decision to record), and the rest need a design or an external change first.

* `v1.6.0`: [issue 249](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/249) (version warnings and unknown versions, which may supersede [0105](0105-send-versions-as-the-spec-declares-or-in-the-path.md)), [issue 255](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/255) (host differences of controllers), [issue 250](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/250) (response content types, which may supersede [0074](0074-answer-with-aspnet-result-types.md)).
* Backlog, labelled `type:spike` and given a "done when": [issue 54](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/54), [issue 55](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/55), [issue 56](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/56) and [issue 57](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/57). Each needs a design or a check before it can be planned.
* `v1.6.0`, as one decision task: [issue 194](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/194) (record which differences of the served OpenAPI document stay, then close it).
* Closed as not planned: [issue 109](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/109) (ongoing pipeline warnings). Nothing left in it can be fixed here. This supersedes the part of [0070](0070-keep-pipelines-free-of-warnings.md) that keeps one issue open for warnings: a new warning that cannot be fixed at once gets a new issue, or the old one is reopened.
* Backlog, unchanged: [issue 47](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/47) and [issue 48](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/48) (left out of 1.0, each depends on another issue).

### Consequences

* Good, because `v1.6.0` holds only work whose scope is known.
* Good, because every backlog issue is a feature waiting on something, or a spike with a "done when".
* Bad, because the spikes (54 to 57) stay unplanned, and closing 109 removes the one place that tracked warnings.
