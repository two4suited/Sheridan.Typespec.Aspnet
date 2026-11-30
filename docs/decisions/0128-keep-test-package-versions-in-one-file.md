---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Keep the versions of the test packages in one file

## Context and Problem Statement

The test projects in `test/dotnet/` each name the version of every package they use. Dependabot ([ADR 0125](0125-update-dependencies-with-dependabot.md)) grouped minor and patch updates, but opened a pull request for each project and package for a new major: 36 for two packages. How should those versions be updated?

## Considered Options

* One file of versions, with NuGet central package management
* Keep the test projects at the versions of the scaffolded projects, updated by hand
* Group major versions in the Dependabot configuration only

## Decision Outcome

Chosen option: "One file of versions", because an update then changes one file, whatever the number of projects.

* `test/dotnet/Directory.Packages.props` names every version. The test projects name packages without one.
* Dependabot also groups new majors, in a pull request apart from minor and patch updates.
* As before, make the same change in `src/scaffold/projects.ts`.

### Consequences

* Good, because a new test project cannot use a different version.
* Bad, because one major version that breaks the tests holds back the others in its group.

## Pros and Cons of the Options

### One file of versions

* Good, because each version is written once.
* Bad, because a new package must be added to that file as well as to the project.

### Keep the test projects at the versions of the scaffolded projects, updated by hand

* Good, because the two cannot drift apart through a bot.
* Bad, because updates are forgotten.

### Group major versions in the Dependabot configuration only

* Good, because it is the smallest change.
* Bad, because each version is still written in many projects.
