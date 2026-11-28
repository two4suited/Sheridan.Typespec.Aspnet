---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Head generated files with a generated notice and no license

## Context and Problem Statement

What header does each generated C# file carry?

## Considered Options

* A generated notice and `#nullable enable`
* The same, plus an option for license lines

## Decision Outcome

Chosen option: "A generated notice and `#nullable enable`", because the owner chose it.

### Consequences

* Good, because every file looks the same.

### Confirmation

[The architecture document](../architecture.md) shows the header. [issue 4](https://github.com/two4suited/openapi.gen.serverside/issues/4) added a CI check for `#nullable enable`.

## Pros and Cons of the Options

### A generated notice and `#nullable enable`

* Good, because tools recognise the file and no license is imposed on the user's code.
* Bad, because users cannot add their own copyright lines.

### The same, plus an option for license lines

* Good, because users can add their own text.
* Bad, because it is one more option to maintain.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
