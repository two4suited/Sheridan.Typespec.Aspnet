---
status: proposed
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Restore a sample's scaffolded projects that lost their reference

## Context and Problem Statement

`npm run compile:samples` has sometimes failed because a scaffolded host or test project lost its `ProjectReference` ([issue 174](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/174)). An editor with the repository open is suspected, not proven. What does the runner do?

## Considered Options

* Put the project back, or scaffold it again, and warn
* Fail with a clearer message
* Write the samples outside the repository

## Decision Outcome

Chosen option: "Put the project back, or scaffold it again, and warn", because what is restored is exactly what the emitter wrote, so nothing it does is hidden, and a run is not lost to an outside change.

* A project that arrives without its reference is scaffolded once more; failing twice fails the run.
* A project that changed before the solution build is put back; one that changed during a failed build is put back and the solution built again, once.

### Consequences

* Good, because an emitter that leaves a reference out still fails.
* Bad, because the cause stays unknown, and a change during a later test build is not repaired.

### Confirmation

A run that removes the references on purpose restores them and passes.

## Pros and Cons of the Options

### Fail with a clearer message

* Good, because nothing is repaired unseen.
* Bad, because runs keep failing.

### Write the samples outside the repository

* Good, because an editor would not watch them.
* Bad, because the output is harder to read, and the cause may be another.

## More Information

Proposed by the agent.
