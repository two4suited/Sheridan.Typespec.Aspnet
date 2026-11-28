# Releases

A release is a GitHub release created by pushing a version tag. It holds the release notes and the packed emitter. Nothing is published to NuGet or npm ([ADR 0014](../decisions/0014-release-from-tags-without-registry-publishing.md)).

![Release notes go through a pull request, are reviewed and merged, then a version tag creates a GitHub release with the notes and the packed emitter](../images/release-flow.png)

## Versions and tags

Versions follow [Semantic Versioning](https://semver.org), with one minor version for each milestone ([ADR 0059](../decisions/0059-release-each-milestone-as-a-minor-version.md)).

| Item | Form | Example |
|---|---|---|
| Version in `package.json` | `X.Y.Z` or `X.Y.Z-label.N` | `0.2.0-alpha.1` |
| Tag | `v` followed by that version | `v0.2.0-alpha.1` |
| Notes file | `docs/releases/<tag>.md` | `docs/releases/v0.2.0-alpha.1.md` |

A version with a label after `-` is marked as a pre-release on GitHub.

Before 1.0, the middle number follows the milestone, so the release notes say what breaks. From 1.0 on, a breaking change raises `X`.

## When to release

Each milestone is released as one minor version ([ADR 0059](../decisions/0059-release-each-milestone-as-a-minor-version.md)).

| Milestone | Release |
|---|---|
| M0 | `v0.0.1` |
| M1 to M6 | `v0.1.0` to `v0.6.0` |
| M7 | `v1.0.0` |

While a milestone is in progress, each issue that changes the emitter gets an alpha of its version, such as `v0.2.0-alpha.1` ([ADR 0049](../decisions/0049-release-an-alpha-after-each-issue.md)). Its version and notes go in the issue's pull request, so one review covers both. Changes only to documentation or the repository need no release. Any release other than an alpha needs the owner's approval first.

When a milestone ends:

1. In a release pull request, combine its alphas' notes into the notes of the milestone's version, and remove the alpha notes files.
2. After the merge, tag and check the release.
3. With the owner's confirmation, delete the alpha releases on GitHub with `gh release delete <tag>`. Their git tags are kept.

If a released milestone needs a fix, raise the last number, such as `v0.2.1`.

`v0.0.1` is the one release made by hand, from the code first tagged `v0.1.0-alpha.1`: the workflow cannot build it, as that code has another version. Its package was packed from that code with the version changed, and the release created with `gh release create v0.0.1 --target <commit> --notes-file docs/releases/v0.0.1.md --latest=false`. The tag this creates starts a workflow run that fails, which is expected.

## Steps

1. In the issue's pull request (or a release pull request), set the version (`npm version <version> --no-git-tag-version`) and add the notes file from the template below. Commit `package.json`, `package-lock.json` and the notes. CI checks the notes against the version.
2. Have Claude Opus review the notes against the changes since the last release.
3. Fix the findings and merge.
4. Tag the merge commit on `main` and push the tag:

```bash
git fetch origin
```

```bash
git tag v0.2.0-alpha.1 origin/main
```

```bash
git push origin v0.2.0-alpha.1
```

The [release workflow](../../.github/workflows/release.yml) then checks the tag, builds and tests, and creates the release. It stops if the tag is not on `main`, the version does not match, or the notes file is missing or incomplete.

If creating the release fails part way, delete the draft it leaves with `gh release delete <tag>`, then re-run the failed job.

## Installing a release

The repository is private, so downloading needs access to it. With the GitHub CLI:

```bash
gh release download v0.2.0-alpha.1 --repo two4suited/Sheridan.Typespec.Aspnet --pattern "*.tgz"
```

```bash
npm install --save-dev ./sheridan-typespec-aspnet-0.2.0-alpha.1.tgz
```

## Notes template

Keep all four headings. Write "None." under one with nothing to say.

```markdown
## Highlights

## Changes

## Breaking changes

## Known issues
```
