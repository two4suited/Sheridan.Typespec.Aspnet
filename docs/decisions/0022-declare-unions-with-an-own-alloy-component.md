---
status: proposed
date: 2026-11-27
decision-makers: Claude (agent)
---

# Declare unions with our own Alloy component

## Context and Problem Statement

Alloy C# 0.25 has no union declaration. How does the emitter write unions?

## Considered Options

* A small component in this repository
* Contribute a union component to Alloy first
* Write union text with string templates

## Decision Outcome

Proposed option: "A small component in this repository", because it unblocks the work and was shown to render in the spike.

### Consequences

* Good, because no upstream change is needed.
* Neutral, because it can be replaced if Alloy adds unions.

### Confirmation

The compiling sample is in [spikes/csharp-unions](../../spikes/csharp-unions/README.md). [issue 17](https://github.com/two4suited/openapi.gen.serverside/issues/17) adds tests for the component.

## Pros and Cons of the Options

### A small component in this repository

* Good, because it works now and keeps references resolving.
* Bad, because it depends on Alloy internals that may change.

### Contribute a union component to Alloy first

* Good, because it would be maintained upstream.
* Bad, because work waits on their release, and then on the emitter framework.

### Write union text with string templates

* Good, because it is very simple.
* Bad, because declarations would not take part in reference resolution.

## More Information

Proposed by the agent from the spike results.
