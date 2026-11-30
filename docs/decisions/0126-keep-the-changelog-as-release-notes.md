---
status: proposed
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Keep the changelog as release notes

## Context and Problem Statement

The 1.0 release asks for a changelog. Each release already has a reviewed notes file, which the site shows ([ADR 0037](0037-generate-site-pages-from-repository-documents.md)). Where is the changelog?

## Considered Options

* A `CHANGELOG.md` that points to the release notes
* A `CHANGELOG.md` holding every release
* Generate it from the notes files

## Decision Outcome

Chosen option: "A `CHANGELOG.md` that points to the release notes", because each change is then written once.

### Consequences

* Good, because nothing has to be kept in step.
* Bad, because the npm package holds no history, only a link to the site in its README.

## Pros and Cons of the Options

### Hold every release in it

* Good, because the history is in one file.
* Bad, because it repeats the notes and can differ from them.

### Generate it

* Good, because it is complete and not written twice.
* Bad, because it needs a script and a check for a file the site already replaces.

## More Information

Proposed by the agent for [issue 53](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/53).
