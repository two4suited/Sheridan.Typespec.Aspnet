# Releases

A release is created by pushing a version tag. It is a GitHub release, holding the release notes and the packed emitter, and for a stable version the same package is published to [npm](https://www.npmjs.com/package/sheridan-typespec-aspnet) ([ADR 0069](../decisions/0069-publish-releases-to-npm.md)). Nothing is published to NuGet. A published version cannot be replaced.

![Release notes go through a pull request, are reviewed and merged, then a version tag creates a GitHub release, and a stable one also publishes the package to npm](../images/release-flow.png)

## Versions and tags

Versions follow [Semantic Versioning](https://semver.org), with a planned version, minor or patch, marked as a label on its issues, such as `v1.3.0` ([ADR 0147](../decisions/0147-plan-releases-with-version-labels.md), [ADR 0186](../decisions/0186-plan-versions-in-triage.md)).

| Item | Form | Example |
|---|---|---|
| Version in `package.json` | `X.Y.Z` or `X.Y.Z-label.N` | `0.3.0-alpha.1` |
| Tag | `v` followed by that version | `v0.3.0-alpha.1` |
| Notes file | `docs/releases/<tag>.md` | `docs/releases/v0.3.0-alpha.1.md` |

The documentation site shows the day each version was tagged, in UTC, as its release date, so the notes do not give one. Make the tag annotated (`git tag -a`): a lightweight tag only has the date of the commit it points to.

A version with a label after `-` is marked as a pre-release on GitHub, and is not published to npm. Other versions are published to npm under `latest`.

Before 1.0, the middle number followed the milestone, so the release notes say what breaks. From 1.0 on, a breaking change raises `X`.

## When to release

A planned version is ready when every issue with its label is closed. Until `v1.1.0`, versions were planned as milestones:

| Milestone | Release |
|---|---|
| M0 | `v0.0.1` |
| M1 to M5 | `v0.1.0` to `v0.5.0` |
| M6 | None: it is part of `v1.0.0` ([ADR 0127](../decisions/0127-skip-v0-6-0.md)) |
| M7 | `v1.0.0` |
| 1.1 | `v1.1.0` |

`v1.2.0` belongs to no milestone: the owner asked for it after [issue 276](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/276). From `v1.3.0`, versions are planned as labels.

While a version is in progress, nothing is released unless the owner asks for an alpha of its version, such as `v0.3.0-alpha.1` ([ADR 0102](../decisions/0102-release-alphas-only-when-asked.md)). An issue's pull request changes neither the version nor the notes, and says in its description what is breaking. The same goes for any other pre-release.

A minor or patch version is released when it is ready, without asking the owner. A major version needs the owner's approval ([ADR 0187](../decisions/0187-release-planned-versions-without-approval.md)).

When a version is ready:

1. In a release pull request, write the notes of the version from every change since the last release, combining the notes of any alphas, and remove the alpha notes files.
2. After the merge, tag and check the release.
3. With the owner's confirmation, delete any alpha releases on GitHub with `gh release delete <tag>`. Their git tags are kept.

If a released version needs a fix, raise the last number, such as `v0.2.1`.

`v0.0.1` is the one release made by hand, from the code first tagged `v0.1.0-alpha.1`: the workflow cannot build it, as that code has another version. Its package was packed from that code with the version changed, and the release created with `gh release create v0.0.1 --target <commit> --notes-file docs/releases/v0.0.1.md --latest=false`. The tag this creates starts a workflow run that fails, which is expected.

## Steps

1. In a release pull request, set the version (`npm version <version> --no-git-tag-version`) and add the notes file from the template below. Commit `package.json`, `package-lock.json` and the notes. `scripts/check.sh` checks the notes against the version.
2. Have the [`reviewer` agent](../../.claude/agents/reviewer.md) (Claude Opus) review the notes against the changes since the last release. Give it that release's tag, as it otherwise reads only the pull request's own changes.
3. Fix the findings with Claude Sonnet and merge.
4. Tag the merge commit on `main` and push the tag:

```bash
git fetch origin
```

```bash
git tag -a v0.3.0-alpha.1 -m v0.3.0-alpha.1 origin/main
```

```bash
git push origin v0.3.0-alpha.1
```

The [release workflow](../../.github/workflows/release.yml) then checks the tag, builds and tests, creates the release, publishes a stable version to npm, and runs the [Docs workflow](../../.github/workflows/docs.yml), which [deploys the documentation site](#the-documentation-site). It stops if the tag is not on `main`, the version does not match, or the notes file is missing or incomplete.

If creating the release fails part way, delete the draft it leaves with `gh release delete <tag>`, then re-run the failed job. If only publishing to npm fails, correct the cause and use **Re-run failed jobs**, not all jobs. If `npm view sheridan-typespec-aspnet@<version> version` already prints the version, it was published, and there is nothing to re-run.

A fix to an older version, such as `v0.2.1` after `v0.3.0`, moves `latest` back to it. Afterwards, the package owner points it at the newest version again:

```bash
npm dist-tag add sheridan-typespec-aspnet@<newest-version> latest
```

## The documentation site

After each release, the Docs workflow builds the site from `main`, with the release notes pages made from the notes files, and deploys it to GitHub Pages ([ADR 0118](../decisions/0118-deploy-the-site-to-github-pages.md)). To update it between releases:

```bash
gh workflow run docs.yml --ref main
```

Pages is set up once, by the owner, under the repository's **Settings → Pages → Source: GitHub Actions**. Until Pages is set up, the Docs run fails; the release is not affected.

## Publishing to npm

Never publish an alpha or any other pre-release to npm. The workflow signs in to npm with [trusted publishing](https://docs.npmjs.com/trusted-publishers), so no token is stored. The package owner sets it up once, in the package's settings on npmjs.com, under **Trusted Publisher** with GitHub Actions:

| Field | Value |
|---|---|
| Organization or user | `two4suited` |
| Repository | `Sheridan.Typespec.Aspnet` |
| Workflow filename | `release.yml` |
| Environment name | Empty |
| Allowed actions | Allow `npm publish` |

npm checks these only when publishing, and they are case sensitive. A new setting expires unless a publish succeeds within two days, so add it shortly before a release. `repository.url` in `package.json` must match the repository.

## Installing a release

Install from npm:

```bash
npm install --save-dev sheridan-typespec-aspnet
```

That installs the latest stable version. Pre-releases are not published (the `0.2.0` alphas went up by mistake with the first publish), and `v0.1.0` and earlier are not on npm. For a version that is not on npm, download it from its GitHub release, if it has one, with the [GitHub CLI](https://cli.github.com):

```bash
gh release download v0.1.0 --repo two4suited/Sheridan.Typespec.Aspnet --pattern "*.tgz"
```

```bash
npm install --save-dev ./typespec-aspnet-0.1.0.tgz
```

## Notes template

Keep all four headings. Write "None." under one with nothing to say.

```markdown
## Highlights

## Changes

## Breaking changes

## Known issues
```
