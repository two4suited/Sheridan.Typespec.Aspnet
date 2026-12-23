# Agent instructions

## Architecture decision records

Any discussion should be made into an ADR.

- Write it in [MADR](https://adr.github.io/madr/) format in `docs/decisions/`, named `NNNN-title-with-dashes.md`, using the next number.
- One decision per record. Include the options that were considered and why one was chosen.
- If the discussion ends without a decision, record it with `status: proposed`.
- When a decision changes, add a new record and mark the old one as superseded.
- Add every record to the index in [docs/decisions/README.md](docs/decisions/README.md).
- Commit the record in the same pull request as the change it explains.

## Documentation

Update the documentation with each issue, in the same pull request ([ADR 0048](docs/decisions/0048-update-documentation-per-issue-and-per-milestone.md)). If an issue's documentation was not updated then, it must be updated before its version is released.

- Update whatever the feature changes: the [README](README.md) (including its options table), [the architecture](docs/architecture.md), [CONTRIBUTING](CONTRIBUTING.md), and the site pages in `website/src/content/docs/`.
- Edit the source documents, not the copies listed in `website/.gitignore`, which each build overwrites ([ADR 0037](docs/decisions/0037-generate-site-pages-from-repository-documents.md)).
- Add a site page for a feature that has none. List it in the sidebar in `website/astro.config.mjs` and in its section in `website/src/components/SiteTitle.astro`.
- Remove "not available yet" notes once the feature works, and never describe unbuilt behaviour as working.
- Diagrams are drawn by `website/scripts/diagrams.mjs`. When behaviour they show changes, edit it, run `npm run diagrams` in `website/`, and commit the PNG files.
- Check with `npm run build` in `website/`, which fails on broken links.

**When every issue with a version's label is closed** ([ADR 0147](docs/decisions/0147-plan-releases-with-version-labels.md)), before calling the version ready:

- Go through every closed issue with that label and check that the documentation covers what it changed.
- Read the README, CONTRIBUTING, the architecture and every site page for statements that are no longer true.
- Fix the gaps in a pull request, and say what was found.

## Working on issues

Comment on the issue as the work goes: at the start, on findings that change the picture, when the pull request opens, after each review, if you stop early and when it is done. The [work-on-issue skill](.claude/skills/work-on-issue/SKILL.md#comment-on-the-issue-as-you-go) says what goes in each ([ADR 0190](docs/decisions/0190-comment-on-issues-while-working-on-them.md)).

## Pull requests

Follow [the pull request workflow](CONTRIBUTING.md#pull-requests) for every change. In short:

1. Branch from `main`, run `scripts/check.sh`, and open a pull request. CI is skipped on the owner's pull requests ([ADR 0191](docs/decisions/0191-skip-ci-for-the-owners-pull-requests.md)) and never runs the samples ([ADR 0111](docs/decisions/0111-run-the-samples-locally-not-in-pull-request-ci.md)): if the change could affect them, run all of `npm run compile:samples` locally before each push, and say in the pull request whether they passed.
2. Have Claude Opus review it from your session, using the `reviewer` agent ([ADR 0082](docs/decisions/0082-review-with-a-slim-agent.md)).
3. Fix the findings with Claude Sonnet, not Opus (a Sonnet subagent if your session runs another model). **Always post the Opus feedback on the pull request, with the solution for each finding**, in the [review layout](CONTRIBUTING.md#pull-requests) ([ADR 0052](docs/decisions/0052-post-review-findings-with-their-solutions.md)). For each finding say what the reviewer found and what was done about it: the fix made, or why it was not made and where it is tracked. Post it before merging.
4. Merge once `scripts/check.sh` has passed on the commit to be merged. A pull request from anyone else runs CI: merge once GitHub reports it able to merge with no failed check ([ADR 0084](docs/decisions/0084-merge-without-waiting-for-checks.md)). Then delete the branch.

Do the whole workflow without asking: commit, push, open the pull request, review it, post the findings, fix them and merge. Do not stop to offer or confirm any of these steps. Ask the owner only a question that needs their decision, such as a choice between approaches or a major version.

## Releases

Follow [the release process](docs/releases/README.md). Pushing a stable version tag publishes the package to npm through the release workflow ([ADR 0069](docs/decisions/0069-publish-releases-to-npm.md)). Never publish by hand, and never publish to NuGet. CI does not run on `main`, so there is no run to check before tagging: the release workflow runs every check except the build of the documentation site. Run `scripts/check.sh` on the commit before tagging it.

**Never publish an alpha, or any other pre-release, to npm.** Alphas are GitHub releases only. Do not remove the check in the release workflow that skips them.

A planned version, minor or patch, is a label on its issues, such as `v1.3.0`, not a milestone ([ADR 0147](docs/decisions/0147-plan-releases-with-version-labels.md), [ADR 0186](docs/decisions/0186-plan-versions-in-triage.md)). When the version is ready, write the notes of that release from everything since the last one, folding in any alpha notes, and ask the owner before deleting alpha releases.

Do not release after each issue ([ADR 0102](docs/decisions/0102-release-alphas-only-when-asked.md)). An issue's pull request changes neither the version nor the release notes; say in its description what is breaking. Release a planned minor or patch version when it is ready, without asking the owner, and say afterwards what was released. Ask before a major version, and make an alpha or other pre-release only when the owner asks for one ([ADR 0187](docs/decisions/0187-release-planned-versions-without-approval.md)).
