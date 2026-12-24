---
name: release-notes
description: Publish and troubleshoot release notes in the docs site. After a release tag is published, a workflow copies the GitHub Release body into the docs release-notes page through a release-notes/<tag> PR that it merges itself. Use when asked about release notes, the release-notes PR, backfilling or correcting notes for a tag, or when the release-notes workflow fails or no PR appears.
---

> **In this repository:** release notes are written by hand in `docs/releases/<tag>.md` in the release pull request, and CI checks them. The workflow, paths and scripts named below do not exist here. Follow [AGENTS.md](../../../AGENTS.md) and [docs/releases/README.md](../../../docs/releases/README.md) instead.

# Release notes

Release notes are automated. This skill checks that the automation ran, corrects published entries, backfills older tags, and diagnoses failures. The steps match Sheridan.Aspire.Pulumi; read the repo's own `release-notes.yml` first if it is another one.

## How it works

1. A release tag is pushed and the **"Publish packages"** workflow publishes it (see the `release` skill).
2. When that workflow completes, `.github/workflows/release-notes.yml` runs.
3. It copies the GitHub Release body into `docs/src/content/docs/reference/release-notes.md` via `docs/scripts/add-release-notes.mjs`. The script demotes headings, drops docs/workflow housekeeping PRs from the changelog, and escapes `<` outside code (PR titles hold generics such as `AddApi<T>` that would be read as HTML). `.github/release.yml` excludes `github-actions[bot]` from the changelog.
4. It pushes a `release-notes/<tag>` branch and opens a PR against `main`, or updates the open one. If nothing changed (the page already has the entry), it opens no PR and starts the docs deploy anyway, in case an earlier run missed the merge.
5. It turns on auto-merge for that PR, or merges it at once if nothing blocks it.
6. It waits up to about 10 minutes for the merge, then starts the docs deploy (`docs.yml`) itself.

So the PR is normally merged soon after it opens, and nobody has to act.

## Rules

- **Never edit the `<!-- releases:start -->` marker** in `release-notes.md`. The script uses it to find where to insert new entries. Don't move, reword, or delete it.
- The script only adds entries. It does nothing when the page already has a `## <tag>` (or `## <tag> (pre-release)`) heading, so **re-running the workflow never changes a published entry**. See "Correct a published entry".
- Write new notes in the **GitHub Release body**, not on the page. After a correction, the two should say the same.

## Upgrade notes

Releases can carry a **"Before you upgrade"** section above the generated changelog, which lists changes that can alter an existing deployment. In Sheridan.Aspire.Pulumi it is added in a follow-up docs PR ("Docs: add upgrade notes to the vX release notes") after the release; the script's changelog filter drops those PRs from later releases. When a release changes behaviour, add this section by correcting the entry (see "Correct a published entry").

## After a release: check the result

```bash
gh run list --workflow release-notes.yml --limit 3
gh api "repos/{owner}/{repo}/pulls?state=all&head={owner}:release-notes/<tag>" --jq '.[] | {number, state, merged_at, html_url}'
gh run list --workflow docs.yml --limit 1
```

- Confirm that the PR is merged, that its diff only adds the new tag's entry below the marker, that the notes read correctly, and that the docs deploy succeeded.
- If the PR is still open, find out why (see Troubleshooting), then merge it with `review-and-merge`; no need to ask the user. That merge starts the docs deploy by itself; only merges by the workflow don't.

## Correct a published entry

1. Correct the GitHub Release: get its id with `gh api repos/{owner}/{repo}/releases/tags/<tag> --jq .id`, then `gh api -X PATCH repos/{owner}/{repo}/releases/<id> -F body=@<file>`.
2. Make the same change to the tag's section in `release-notes.md` in a normal PR. On the page, headings sit two levels deeper than in the Release (`##` becomes `####`).
3. Merge it with `review-and-merge`, and check that the docs deploy ran.

If the session can't edit the Release, do steps 2 and 3 and say in the report that the Release still has the old text.

## Backfill an older tag

Run the workflow manually with its `tag` input:

```bash
gh workflow run release-notes.yml --ref main -f tag=<tag>   # without --ref, gh uses GraphQL
gh run list --workflow release-notes.yml --limit 1
gh run watch <run-id> --exit-status
```

The tag must already have a published GitHub Release (`gh api repos/{owner}/{repo}/releases/tags/<tag>`). If doing several, go from oldest to newest and wait for each PR to merge before starting the next, to avoid conflicts on the same page. The script always inserts at the top, so if the page already has newer releases, move the entry to its place in a PR afterward.

## Troubleshooting

- **Workflow ran but no PR / "not permitted to create pull requests":** repo setting **Settings → Actions → General → Workflow permissions → "Allow GitHub Actions to create and approve pull requests"** must be enabled. This is a repo admin setting; tell the user rather than changing it.
- **PR opened but not merged, and the run failed at "Open pull request":** **Settings → General → Pull Requests → "Allow auto-merge"** must be enabled, because the workflow uses `gh pr merge --auto --squash`. Tell the user, as above.
- **PR still open, and the run failed at "Redeploy docs after merge":** something blocks the auto-merge, such as a required check. PRs opened with the Actions token don't start `pull_request` workflows, so such a check never reports.
- **PR merged but the docs are old:** the run stops waiting after about 10 minutes. Run `gh workflow run docs.yml --ref main`, or re-run the workflow with the `tag` input, which starts the deploy when the entry already exists. Docs deploys queue behind each other; only pull request builds cancel older ones.
- **Workflow didn't run:** it triggers on the "Publish packages" workflow *completing*. Check that run finished and succeeded (`gh run list --workflow "Publish packages"`). If it failed, fix that first; use the manual `tag` input once a Release exists.
- **Script can't find the marker:** someone edited `<!-- releases:start -->`. Restore it from git history on `main`.
- **"already in the release notes; nothing to do":** the page has an entry for the tag. To change it, see "Correct a published entry".
- **A `release-notes/<tag>` branch or PR already exists:** not a problem. A re-run overwrites the branch and reuses the open PR.
- **Empty or wrong notes:** the Release body was empty or edited late. If the entry is already on the page, see "Correct a published entry". If it isn't, fix the Release and run the workflow with the `tag` input.

## Report

Give the user: the tag, the workflow run link, the `release-notes/<tag>` PR link and its state, and whether the docs redeployed.
