---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Make Minimal API handlers public so that they can be tested

## Context and Problem Statement

[Issue 29](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/29) asks for handler unit tests that assert on typed results. The handlers were private. How does a test reach them?

## Considered Options

* Public static methods
* Internal methods, visible to the test project
* Testing only over HTTP

## Decision Outcome

Chosen option: "Public static methods", because it works for a test project of any name.

### Consequences

* Good, because a handler is called with a fake service, and its result asserted on.
* Bad, because handlers are part of the generated library's public surface, and their signatures change with the spec.

### Confirmation

`test/dotnet/widgets.Tests` calls them.

## Pros and Cons of the Options

### Internal methods, visible to the test project

* Bad, because the generated project must name every assembly that tests it.

### Testing only over HTTP

* Bad, because it does not meet the issue.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-28.
