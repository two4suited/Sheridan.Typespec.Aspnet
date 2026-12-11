---
name: release-notes
description: Publish and troubleshoot release notes in the docs site. After a release tag is published, a workflow copies the GitHub Release body into the docs release-notes page and opens a release-notes/<tag> PR. Use when asked about release notes, the release-notes PR, backfilling notes for an older tag, or when the release-notes workflow fails or no PR appears.
---

> **In this repository:** release notes are written by hand in `docs/releases/<tag>.md` in the release pull request, and CI checks them. The workflow, paths and scripts named below do not exist here. Follow [AGENTS.md](../../../AGENTS.md) and [docs/releases/README.md](../../../docs/releases/README.md) instead.

# Release notes

Release notes are automated. This skill checks the automation ran, helps merge its PR, backfills older tags, and diagnoses failures. It does not write release notes by hand.

## How it works

1. A release tag is pushed and the **"Publish packages"** workflow publishes it (see the `release` skill).
2. When that workflow completes, `.github/workflows/release-notes.yml` runs.
3. It copies the GitHub Release body into `docs/src/content/docs/reference/release-notes.md` via `docs/scripts/add-release-notes.mjs`.
4. It opens a `release-notes/<tag>` PR against `main`.
5. Merging that PR redeploys the docs.

## Rules

- **Never edit the `<!-- releases:start -->` marker** in `release-notes.md`. The script uses it to find where to insert new entries. Don't move, reword, or delete it, and don't hand-edit entries the script manages.
- Put the content in the **GitHub Release body** (the source of truth). To change what appears in the docs, edit the Release and re-run, not the docs page.

## After a release: check the PR

```bash
gh run list --workflow release-notes.yml --limit 3
gh pr list --head "release-notes/<tag>"
```

- Confirm the PR exists, its diff only adds the new tag's entry below the marker, and the notes read correctly.
- Merging redeploys the docs, so get the user's OK before merging (or merge only if they asked). Watch the docs deploy afterward.

## Backfill an older tag

Run the workflow manually with its `tag` input:

```bash
gh workflow run release-notes.yml -f tag=<tag>
gh run list --workflow release-notes.yml --limit 1
gh run watch <run-id> --exit-status
```

The tag must already have a published GitHub Release (`gh release view <tag>`). Backfill oldest to newest if doing several, and merge each PR before starting the next to avoid conflicts on the same page.

## Troubleshooting

- **Workflow ran but no PR / "not permitted to create pull requests":** repo setting **Settings → Actions → General → Workflow permissions → "Allow GitHub Actions to create and approve pull requests"** must be enabled. This is a repo admin setting; tell the user rather than changing it.
- **Workflow didn't run:** it triggers on the "Publish packages" workflow *completing*. Check that run finished and succeeded (`gh run list --workflow "Publish packages"`). If it failed, fix that first; use the manual `tag` input once a Release exists.
- **Script can't find the marker:** someone edited `<!-- releases:start -->`. Restore it from git history on `main`.
- **Duplicate or conflicting PR:** a `release-notes/<tag>` branch already exists. Close the stale PR (with the user's OK), delete its branch, and re-run.
- **Empty or wrong notes:** the Release body was empty or edited late. Fix the GitHub Release (`gh release edit <tag> --notes-file <file>`, with the user's OK), then re-run via the manual `tag` input.

## Report

Give the user: the tag, the workflow run link, the `release-notes/<tag>` PR link and its state, and whether the docs redeployed.
