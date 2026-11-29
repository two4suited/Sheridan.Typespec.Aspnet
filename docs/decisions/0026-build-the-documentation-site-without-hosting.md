---
status: superseded by [0118](0118-deploy-the-site-to-github-pages.md)
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Build the documentation site without hosting it yet

## Context and Problem Statement

The repository is private. Where is the documentation site hosted?

## Considered Options

* Build and check it only, deciding hosting later
* GitHub Pages now
* Another host

## Decision Outcome

Chosen option: "Build and check it only, deciding hosting later", because the owner chose it.

### Consequences

* Neutral, because deploying the site moves to the release milestone.

### Confirmation

[issue 61](https://github.com/two4suited/openapi.gen.serverside/issues/61) builds the site; [issue 62](https://github.com/two4suited/openapi.gen.serverside/issues/62) covers deployment later.

## Pros and Cons of the Options

### Build and check it only, deciding hosting later

* Good, because nothing becomes public and no paid plan is needed.
* Bad, because there is no site to read online.

### GitHub Pages now

* Good, because the site is online.
* Bad, because it needs a paid plan or a public repository, and the site is normally public.

### Another host

* Good, because it is independent of the GitHub plan.
* Bad, because it needs an account and credentials.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
