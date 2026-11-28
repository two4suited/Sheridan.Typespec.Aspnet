---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Generate documentation site pages from repository documents

## Context and Problem Statement

The architecture document, decision records, release notes and option table live in the repository. The documentation site needs the same content. How does it get there?

## Considered Options

* A script copies them when the site builds
* Move the documents into the site folder
* Maintain separate copies

## Decision Outcome

Chosen option: "A script copies them when the site builds", because each document stays in one place.

### Consequences

* Good, because a new record or release note appears on the site without extra work.
* Neutral, because the site lives in `website/` with its own `package.json`.

### Confirmation

CI builds the site and fails on broken internal links. Added by [issue 61](https://github.com/two4suited/openapi.gen.serverside/issues/61).

## Pros and Cons of the Options

### A script copies them when the site builds

* Good, because each document is written once.
* Bad, because the script must rewrite links and add titles.

### Move the documents into the site folder

* Good, because no script is needed.
* Bad, because they become harder to read in the repository, and records and release notes have fixed locations.

### Maintain separate copies

* Good, because each can be written for its reader.
* Bad, because they drift apart.

## More Information

The agent proposed this. The owner accepted it on 2026-11-27.
