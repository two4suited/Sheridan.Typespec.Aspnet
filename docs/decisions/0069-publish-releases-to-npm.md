---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Publish releases to npm from the release workflow

## Context and Problem Statement

It replaces [0014](0014-release-from-tags-without-registry-publishing.md). The owner wants releases published to a package registry, from a pipeline. The emitter is an npm package. The repository is private. Where are releases published, and how does the workflow sign in?

## Considered Options

* npm, with trusted publishing
* npm, with an access token stored as a repository secret
* GitHub Packages
* NuGet

## Decision Outcome

Chosen option: "npm, with trusted publishing", because users install the emitter with npm, and the workflow then needs no stored secret.

### Consequences

* Good, because users install a release by name.
* Good, because no token is stored or renewed.
* Bad, because anyone can download the published package, although the repository is private.
* Bad, because a published version cannot be replaced.
* Neutral, because only stable versions go to npm. Alphas and other pre-releases stay GitHub releases, so the tags pushed under [0049](0049-release-an-alpha-after-each-issue.md) publish nothing there.
* Neutral, because every stable version is published under `latest`. A fix to an older milestone would move `latest` back, so its tag must be corrected by hand.
* Bad, because pushing a stable tag publishes with no further approval step, so the tag is the approval.
* Neutral, because npm records no provenance for a private repository.
* Neutral, because the first publish is made by hand, as a package must exist before npm can trust a workflow. The owner publishes `0.2.0` that way, packed from its tag with `"private": true` removed, so it differs from the GitHub release's package in `package.json`. The `0.2.0` alphas were also published by the first publish, against the owner's wish; that does not change the rule. Versions before them are not published.
* Neutral, because [0025](0025-attach-the-packed-emitter-to-releases.md) still holds.

### Confirmation

The `npm` job in the [release workflow](../../.github/workflows/release.yml) publishes the package the build job packed, for stable versions only. It first runs for the next stable tag.

## Pros and Cons of the Options

### npm, with trusted publishing

* Good, because npm accepts a short-lived credential from the named workflow.
* Bad, because it is set up on npmjs.com, outside the repository.

### npm, with an access token stored as a repository secret

* Good, because it is familiar.
* Bad, because the token can leak, and expires.

### GitHub Packages

* Good, because the package can stay private.
* Bad, because the package needs the owner's scope, which changes the name users configure.
* Bad, because installing needs a token.

### NuGet

* Good, because the users write .NET.
* Bad, because the repository has no .NET package, and TypeSpec loads emitters from npm.

## More Information

The owner chose npm, publishing from a pipeline, and no alphas on npm on 2026-11-28. The agent drafted the context, pros and cons. npm's requirements are in [its trusted publishing documentation](https://docs.npmjs.com/trusted-publishers).
