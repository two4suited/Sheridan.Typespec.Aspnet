---
name: protect-main-branch
description: >-
  Protect the default branch (main) of a new GitHub repository with a ruleset: require pull requests, block force pushes and deletion, require linear history, optionally require status checks, and enable squash-only merges with auto-delete of branches. Use when setting up a new repo, or when asked to protect main, lock down the default branch, or add branch protection.
---

> **In this repository:** `main` is already protected as [ADR 0167](../../../docs/decisions/0167-protect-main-with-a-ruleset.md) describes. Do not run this skill here: it would require linear history, required status checks and squash-only merges, which that ADR rejects. It is for new repositories.

# Protect the main branch of a new repo

Pairs with `review-and-merge`: all changes reach `main` through a PR, Opus reviews it, and it is merged with squash.

## 0. Preconditions

- Confirm the repo and that you have admin rights: `gh api repos/{owner}/{repo} --jq '{full_name, default_branch, private, admin: .permissions.admin}'`. `admin` must be `true`.
- The repo needs at least one commit on the default branch (push an initial commit first).
- Private repos on a free GitHub plan can't enforce rulesets/branch protection. If the API returns a 403 about upgrading, tell the user instead of working around it.
- Changing repo settings is outward-facing: tell the user what will be applied and get a yes before running the commands below, unless they already asked for exactly this.
- Claude Code cloud sessions can read rulesets but refuse to write them or repository settings (403). There, give the user the commands from steps 2 and 3 to run, then verify with step 4.

## 1. Detect existing protection

```bash
gh api repos/{owner}/{repo}/rulesets --jq '.[] | {id,name,enforcement}'
gh api repos/{owner}/{repo}/branches/main/protection 2>&1 | head -5
```

If a ruleset for the default branch already exists, update it (`PUT repos/{owner}/{repo}/rulesets/<id>`) rather than creating a duplicate.

## 2. Create the ruleset

Defaults (solo-friendly: PRs required, but zero required approvals so the author can merge their own PR; raise it for teams):

```bash
gh api repos/{owner}/{repo}/rulesets --method POST --input - <<'JSON'
{
  "name": "Protect main",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "required_linear_history" },
    { "type": "pull_request", "parameters": {
        "required_approving_review_count": 0,
        "dismiss_stale_reviews_on_push": false,
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_review_thread_resolution": false } }
  ]
}
JSON
```

Do not add a bypass actor by default, so even admins go through a PR. Mention to the user that adding the repo admin role as a bypass is available if they want an escape hatch.

### Required status checks (only if CI exists)

If the repo has GitHub Actions workflows, add this rule after the first workflow run so the check names exist (use the job names shown by `gh api repos/{owner}/{repo}/commits/<sha>/check-runs --jq '.check_runs[].name'`):

```json
{ "type": "required_status_checks", "parameters": {
    "strict_required_status_checks_policy": true,
    "required_status_checks": [ { "context": "build" } ] } }
```

Never require a check that doesn't exist yet: it blocks every PR.

## 3. Merge settings

Squash-only, tidy branches:

```bash
gh api repos/{owner}/{repo} --method PATCH \
  -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false \
  -F delete_branch_on_merge=true -F allow_auto_merge=true \
  -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=PR_BODY
```

## 4. Verify

```bash
gh api repos/{owner}/{repo}/rulesets --jq '.[] | {name,enforcement}'
git push origin HEAD:main   # should now be rejected; skip if you have nothing safe to push
```

Prefer checking the ruleset via the API over attempting a real push. Report to the user what was applied: ruleset name and rules, merge settings, and anything skipped (status checks, plan limits).
