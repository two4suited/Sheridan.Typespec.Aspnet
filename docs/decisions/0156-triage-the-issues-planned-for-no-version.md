---
status: proposed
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

Chosen option: "Plan the issues with a clear done-when for `v1.6.0` and keep the rest in the backlog", because the first three are small and well scoped, and the rest need a design or an external change first.

* `v1.6.0`: [249](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/249) (version warnings and unknown versions, which may supersede [0105](0105-send-versions-as-the-spec-declares-or-in-the-path.md)), [255](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/255) (host differences of controllers), [250](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/250) (response content types, which may supersede [0074](0074-answer-with-aspnet-result-types.md)).
* Backlog, labelled `type:spike` and given a "done when": 54, 55, 56 and 57. Each needs a design or a check before it can be planned.
* `v1.6.0`, as one decision task: 194 (record which differences of the served OpenAPI document stay, then close it).
* Closed as not planned: 109 (ongoing pipeline warnings). Nothing left in it can be fixed here; reopen it if a new warning appears.
* Backlog, unchanged: 47 and 48 (left out of 1.0, each depends on another issue).

### Consequences

* Good, because `v1.6.0` holds only work whose scope is known.
* Neutral, because this record stays `proposed` until the owner confirms the plan for `v1.6.0`.
