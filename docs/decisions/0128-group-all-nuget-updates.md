---
status: proposed
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Group all NuGet updates

## Context and Problem Statement

[ADR 0125](0125-update-dependencies-with-dependabot.md) groups minor and patch updates. For NuGet, each major update of a package then got a pull request for each test project: two packages made 36. How are NuGet updates grouped?

## Considered Options

* One pull request for all NuGet updates, majors included
* Propose no NuGet majors
* Keep one for each project and package

## Decision Outcome

Chosen option: "One pull request for all NuGet updates", because majors are still noticed, without a pull request for each project. The rest of ADR 0125 stands.

### Consequences

* Good, because one pull request updates every test project, as the scaffolded projects need too.
* Bad, because a major that breaks the build holds back the other updates in it.

## Pros and Cons of the Options

### Propose no NuGet majors

* Good, because minor and patch updates are never held back.
* Bad, because a new major goes unnoticed.

### Keep one for each project and package

* Good, because each can be merged apart.
* Bad, because there are too many to review, and the test projects would differ from each other.

## More Information

Proposed by the agent.
