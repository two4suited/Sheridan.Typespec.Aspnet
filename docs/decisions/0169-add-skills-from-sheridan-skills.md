---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Add skills from Sheridan.Skills

## Context and Problem Statement

The owner keeps reusable agent skills in [Sheridan.Skills](https://github.com/two4suited/Sheridan.Skills). Which of them should this repository carry, and where?

## Considered Options

* Copy the skills that apply to this repository into `.claude/skills/`
* Copy all eleven skills into `.claude/skills/`
* Install all of them for the user in `~/.claude/skills`
* Symlink the user's skills folder to a checkout of Sheridan.Skills

## Decision Outcome

Chosen option: "Copy the skills that apply to this repository into `.claude/skills/`", because the owner chose it. The repository carries `typespec-aspnet`, `work-on-issue`, `release`, `release-notes` and `protect-main-branch`. The Aspire template skills concern other repositories and are left out. Committed skills travel with the repository, so every session and contributor gets them.

The copies can drift from Sheridan.Skills. Where a skill disagrees with [AGENTS.md](../../AGENTS.md), such as the release process or the pull request workflow, AGENTS.md and the ADRs it links win.
