---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Deploy the documentation site to GitHub Pages

## Context and Problem Statement

The documentation site was built but not hosted ([0026](0026-build-the-documentation-site-without-hosting.md)). A release is to publish it ([issue 62](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/62)). Where, and how?

## Considered Options

* GitHub Pages, deployed by a workflow
* Cloudflare Pages
* Keep it unhosted

## Decision Outcome

Chosen option: "GitHub Pages, deployed by a workflow", because the owner chose to deploy it as [the Docs workflow of Sheridan.Aspire.Pulumi](https://github.com/two4suited/Sheridan.Aspire.Pulumi/actions/runs/45088848974) does: a job builds the site and uploads it, and a job deploys it with `actions/deploy-pages`.

* The release workflow starts the Docs workflow on `main` after creating a release, and it can be run by hand. The other repository also deploys on pushes; this one is deployed with releases, as the issue asks.
* The workflow tells the build the address and path Pages serves it under. Links between pages start at the root, and a Markdown plugin puts the path before them.
* The owner turns Pages on in the repository's settings.

### Consequences

* Good, because it needs no other account or secret.
* Bad, because the site is public although the repository is private, and Pages for a private repository needs a paid GitHub plan.
* Bad, because links from the site into the repository do not open for people without access to it.

### Confirmation

CI builds the site and checks its links. A release is followed by a Docs run.

## Pros and Cons of the Options

### Cloudflare Pages

* Good, because it does not depend on the GitHub plan.
* Bad, because it needs an account and a token.

### Keep it unhosted

* Good, because nothing becomes public.
* Bad, because there is no site to read.

## More Information

Supersedes 0026. The owner chose the host and pointed to the workflow to follow; the agent drafted the rest.
