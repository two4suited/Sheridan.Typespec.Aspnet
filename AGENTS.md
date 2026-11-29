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

Update the documentation with each issue, in the same pull request ([ADR 0048](docs/decisions/0048-update-documentation-per-issue-and-per-milestone.md)). If an issue's documentation was not updated then, it must be updated when its milestone ends.

- Update whatever the feature changes: the [README](README.md) (including its options table), [the architecture](docs/architecture.md), [CONTRIBUTING](CONTRIBUTING.md), and the site pages in `website/src/content/docs/`.
- Edit the source documents, not the copies listed in `website/.gitignore`, which each build overwrites ([ADR 0037](docs/decisions/0037-generate-site-pages-from-repository-documents.md)).
- Add a site page for a feature that has none. List it in the sidebar in `website/astro.config.mjs` and in its section in `website/src/components/SiteTitle.astro`.
- Remove "not available yet" notes once the feature works, and never describe unbuilt behaviour as working.
- Diagrams are drawn by `website/scripts/diagrams.mjs`. When behaviour they show changes, edit it, run `npm run diagrams` in `website/`, and commit the PNG files.
- Check with `npm run build` in `website/`, which fails on broken links.

**At the end of each milestone**, before calling it done:

- Go through every issue closed in the milestone and check that the documentation covers what it changed.
- Read the README, CONTRIBUTING, the architecture and every site page for statements that are no longer true.
- Fix the gaps in a pull request, and say what was found.

## Pull requests

Follow [the pull request workflow](CONTRIBUTING.md#pull-requests) for every change. In short:

1. Branch from `main`, run `npm run check`, and open a pull request.
2. Have Claude Opus review it from your session, using the `reviewer` agent ([ADR 0082](docs/decisions/0082-review-with-a-slim-agent.md)).
3. Fix the findings with Claude Sonnet, not Opus (a Sonnet subagent if your session runs another model). **Always post the Opus feedback on the pull request, with the solution for each finding**, in the [review layout](CONTRIBUTING.md#pull-requests) ([ADR 0052](docs/decisions/0052-post-review-findings-with-their-solutions.md)). For each finding say what the reviewer found and what was done about it: the fix made, or why it was not made and where it is tracked. Post it before merging.
4. Merge once GitHub reports the pull request able to merge with no failed check, without waiting for checks still running ([ADR 0084](docs/decisions/0084-merge-without-waiting-for-checks.md)). Then delete the branch, and check the CI run on `main`: fix a failure before merging or releasing anything else.

Ask the owner before anything that needs their decision.

## Releases

Follow [the release process](docs/releases/README.md). Pushing a stable version tag publishes the package to npm through the release workflow ([ADR 0069](docs/decisions/0069-publish-releases-to-npm.md)). Never publish by hand, and never publish to NuGet.

**Never publish an alpha, or any other pre-release, to npm.** Alphas are GitHub releases only. Do not remove the check in the release workflow that skips them.

Milestone N is released as `v0.N.0`; M0 is `v0.0.1` and M7 is `v1.0.0` ([ADR 0059](docs/decisions/0059-release-each-milestone-as-a-minor-version.md)). At the end of a milestone, roll its alphas into that release, and ask the owner before deleting the alpha releases.

During a milestone, make an alpha release of its version after each issue that changes the emitter, and push its tag without asking ([ADR 0049](docs/decisions/0049-release-an-alpha-after-each-issue.md)). Put the version and release notes in the issue's own pull request, so the review covers them. After the merge, tag, check the release, and tell the owner what was released. Ask before any other release, such as a beta, release candidate or stable version.
