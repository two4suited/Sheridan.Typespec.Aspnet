---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Name result unions and their cases

## Context and Problem Statement

Each operation has a result union with a case for each response. What are the union, the cases and their members called?

## Considered Options

* `<Group><Operation>Result`, cases by status
* `<Operation>Result`, lengthened only on a clash

## Decision Outcome

Chosen option: "`<Group><Operation>Result`, cases by status", because names are predictable and stable.

### Consequences

* Neutral, because ranges are named `ClientError` or similar, `default` is `Default`, and one status with several bodies adds the body's type.
* Neutral, because cases are positional records, as they are never bound or validated.
* Bad, because responses differing only in content type share a case.

### Confirmation

`test/services.test.ts` and `test/dotnet/services.Tests` cover them. Added by [issue 17](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/17).

## Pros and Cons of the Options

### `<Group><Operation>Result`, cases by status

* Good, because a name never changes when another group is added.
* Good, because cases read like the status they stand for.
* Bad, because names can be long.

### `<Operation>Result`, lengthened only on a clash

* Good, because names are short.
* Bad, because adding a group renames existing types.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
