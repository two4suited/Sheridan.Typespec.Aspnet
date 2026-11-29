---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Name content types on each result, not with Produces

## Context and Problem Statement

[Issue 31](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/31) asks for `[Consumes]` and `[Produces]`. `[Produces]` is also a filter: it replaces the content types of every object result of an action, including MVC's problem details. An operation can answer different statuses with different content types. Is `[Produces]` generated?

## Considered Options

* No `[Produces]`: each result names its content type
* `[Produces]` on actions whose JSON responses all share one content type

## Decision Outcome

Chosen option: "No `[Produces]`: each result names its content type" ([ADR 0087](0087-return-iactionresult-from-controller-actions.md)), because it answers as the spec says for every status. `[Consumes]` is generated.

### Consequences

* Good, because a problem body keeps `application/problem+json`.
* Bad, because the signature does not say what an action produces, so [issue 34](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/34) must declare it for each status with `[ProducesResponseType]`.

### Confirmation

The results sample's HTTP tests check the content types of responses in both styles.

## Pros and Cons of the Options

### `[Produces]` on actions whose JSON responses all share one content type

* Good, because the action says what it answers with.
* Bad, because it would also change the content type of error bodies MVC writes.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
