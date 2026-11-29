---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Keep some answers the HTTP specs do not expect

## Context and Problem Statement

Some HTTP specs scenarios fail although the generated server does what it was built to do ([issue 163](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/163)). Is each a fault to change, or a difference to keep?

## Considered Options

* Keep these answers, and say so on the conformance page
* Change the server to answer as each scenario expects
* Decide each when someone asks

## Decision Outcome

Chosen option: "Keep these answers, and say so on the conformance page", because each follows an earlier choice or what HTTP means by the status, and changing them before 1.0 would trade that for a test result.

| Answer | Why it stays |
|---|---|
| `401` for invalid or missing credentials, not `403` | The caller is not known. `403` is for a known caller who may not |
| `404` for an `Accept` header naming none of a response's content types, not `400` | It is how the routes are matched. `406` would suit better than either, and could be added later |
| `400` for an unknown value of a fixed enum, not `500` | The request is at fault ([0073](0073-read-inputs-strictly.md)) |
| A date and time in a header without a fraction of zero | Both are the same RFC 3339 instant |
| Routes starting with the version where no parameter is typed as the version enum | [0105](0105-send-versions-as-the-spec-declares-or-in-the-path.md) |
| `400` for `null` where a hand-written merge-patch model does not allow it | The model says what may be sent. `MergePatchUpdate<T>` allows it |

### Consequences

* Good, because behaviour stays as documented.
* Bad, because the conformance result counts these as failures.
* Bad, because a client built to a scenario's expectation sees another status.
* Bad, because refusing `null` can be argued a fault: [RFC 7396](https://www.rfc-editor.org/rfc/rfc7396) reads `null` in a merge patch as removing the member, and such a model can then never clear that property. The same server takes `null` for an entry of a dictionary.

### Confirmation

`test/conformance/expected.json` names each scenario.

## Pros and Cons of the Options

### Change the server to answer as each scenario expects

* Good, because more scenarios would pass.
* Bad, because several answers would say the wrong thing.

### Decide each when someone asks

* Good, because nothing is decided early.
* Bad, because 1.0 would fix the behaviour without a record.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-29.
