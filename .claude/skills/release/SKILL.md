---
name: release
description: Cut a release by pushing a version tag that triggers the repo's release workflow. Packages (NuGet, npm, PyPI, etc.) use semantic versioning (vMAJOR.MINOR.PATCH); apps/deployables use calendar versioning (vYYYY.MM.DD). Use when asked to release, ship, publish, cut a release, tag a version, or bump the version, and when every issue planned for a package's next version is closed.
---

> **In this repository:** follow [docs/releases/README.md](../../../docs/releases/README.md) and [AGENTS.md](../../../AGENTS.md), which override the steps below. A release goes through a release pull request that sets the version and adds `docs/releases/<tag>.md` before the tag is pushed. Versions are planned with labels ([ADR 0147](../../../docs/decisions/0147-plan-releases-with-version-labels.md)). Release a planned version once it is ready, without asking, but ask before a major version ([ADR 0187](../../../docs/decisions/0187-release-planned-versions-without-approval.md)). Make an alpha or other pre-release only when the owner asks ([ADR 0102](../../../docs/decisions/0102-release-alphas-only-when-asked.md)), never publish one to npm, and never publish to NuGet. Ignore the NuGet, PyPI and calendar-versioning parts.

# Release

Releasing means **pushing a tag**. A tag-triggered GitHub Actions workflow does the rest: deploy / publish (NuGet, npm, etc.) and then create the GitHub Release. This skill picks the version, pushes the tag, and watches the run. It does not publish anything itself and does not create the GitHub Release.

## Who decides

- **Package:** release without asking. The user doesn't want to be in the loop for releases. Do it when they ask, or when every issue planned for the version is closed and merged, not after every merge. Tell them afterward what was released.
- **Major version of a package** (`1.0` and later): ask first, because it breaks people who use it.
- **App:** the tag deploys to production, so it needs the user's request. The same goes for a package whose tag also deploys an app or infrastructure to production. Updating a documentation site doesn't count as a production deploy.

Where the repo's `AGENTS.md`, `CLAUDE.md` or release docs set their own rule, follow that.

## 1. Preflight

- `git fetch --tags origin`, then confirm you're on the default branch, up to date with `origin`, with a clean working tree. Release only from the default branch.
- Confirm the code to release is merged: no open PR the user expects to be included (`gh api "repos/{owner}/{repo}/pulls?state=open&per_page=100" --jq '.[] | {number, title}'`).
- If the repo runs CI on the default branch, confirm it is green for the head commit (`gh run list --branch main --limit 3`). If it doesn't, run the repo's local check script (such as `scripts/check.sh`) on that commit.
- For multi-package repos, check that any new project is packable and included in the pack step (e.g. under `src/`, in the solution, `IsPackable` not false) before tagging; `dotnet pack` locally if unsure.
- Confirm a tag-triggered workflow exists: look in `.github/workflows/` for `on: push: tags:` (or `release`). If there isn't one, stop and tell the user; don't tag, since nothing would publish.

## 2. Decide: package or app

Infer from the repo, and ask the user only if it's unclear or mixed:

- **Package** if it publishes to a registry: `IsPackable`/`PackageId` in a `.csproj`, `package.json` without `"private": true` and with a publish step, `pyproject.toml` with a build backend, a `nuget push` / `npm publish` step in the workflow.
- **App** if the workflow deploys something (container image, cloud deploy, web app) and nothing is published to a package registry.

If a repo contains both, ask which is being released. If one tag does both, use semantic versioning.

## 3. Choose the version

Find the latest tag of the right scheme: `git tag --list 'v*' --sort=-v:refname | head`.

### Package: semantic versioning `vMAJOR.MINOR.PATCH`

1. List changes since the last tag: `git log <last-tag>..HEAD --oneline` plus the merged PRs (`gh api --paginate -X GET search/issues -F q='repo:{owner}/{repo} is:pr is:merged merged:>=<date of last tag>' -F per_page=100 --jq '.items[] | {number, title}'`).
2. Choose the bump: breaking change = **major**, new backwards-compatible feature = **minor**, fixes/docs/internal = **patch**. For `0.x` versions, breaking changes bump minor. First release with no prior tag: use `v0.1.0` (or `v1.0.0` if the user says it's stable).
3. If the repo plans versions with labels such as `v1.3.0`, list the open issues that carry the chosen version's label. Finish them first or move them to the next version, and say so if the chosen number differs from the planned one.
4. Write down the version and a short changelog for the report, then tag. Wait for the user's confirmation only for a major version.

### App: calendar versioning `vYYYY.MM.DD`

- Use today's date (`date +%Y.%m.%d`), zero-padded: `v2026.12.11`.
- If that tag already exists (second release the same day), append a counter: `v2026.12.11.1`, then `.2`, and so on.
- No bump decision is needed. The user's request to release is the approval.

## 4. Tag and push

Make sure the tag doesn't exist (`git rev-parse -q --verify refs/tags/<tag>`). Then:

```bash
git fetch origin
git tag -a <tag> -m "<tag>" origin/main   # tag the tip of origin/main
git push origin <tag>
```

**Push the tag only. Never run `gh release create`** (or create a GitHub Release any other way) before or after: the workflow creates the Release itself, and a pre-existing Release makes it fail.

Pushing a tag publishes to external registries or production and is hard to reverse, so finish the preflight and check "Who decides" first. Never force-push or move an existing tag.

## 5. Watch the release workflow

```bash
gh run list --workflow <release-workflow> --limit 3
gh run watch <run-id> --exit-status
```

Then verify the outcome: `gh api repos/{owner}/{repo}/releases/tags/<tag>` returns the Release and it shows the expected notes/assets, and (for packages) the new version is visible on the registry.

- **NuGet:** check the workflow's pack step output (e.g. `ls -1 artifacts`) lists every expected package, then `https://www.nuget.org/packages/<PackageId>`. A brand-new package can take up to an hour to validate and index, so don't treat a missing page right away as a failure.
- Publishing may use trusted publishing (OIDC) with a repo variable such as `NUGET_USER` rather than a stored API key. If auth fails, check that variable and the registry's trusted-publisher config instead of looking for a key.

## 6. If it fails

- Report the failing step and log excerpt (`gh run view <run-id> --log-failed`). Don't retry blindly.
- If a Release for the tag already exists (someone created one by hand), the workflow fails at the release step: delete that Release (with the user's OK) and re-run the workflow.
- If the workflow failed **before** anything was published, fix the cause on `main` via the normal PR flow, then delete the tag (`git push origin :refs/tags/<tag>` and `git tag -d <tag>`, only with the user's OK) and release again. Without that OK, leave the tag and cut the next patch. If it failed **after** publishing, never reuse the version: registries won't accept it again. Cut the next patch (or next same-day counter) instead.

## 7. Report

Give the user: the tag, why that version, a short changelog, the workflow run link, the GitHub Release link, and what was published where.

If open issues still carry the released version as a label, say which, and offer `triage-issues` to move them to the next one.
