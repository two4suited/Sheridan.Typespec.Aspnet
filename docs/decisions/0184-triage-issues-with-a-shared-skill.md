---
status: accepted, partly superseded by [0186](0186-plan-versions-in-triage.md)
date: 2026-12-22
decision-makers: Brian Sheridan
---

# Triage issues with a skill shared by every repository

## Context and Problem Statement

Open issues say whether they are planned ([0146](0146-label-unplanned-issues-instead-of-a-backlog-milestone.md), [0147](0147-plan-releases-with-version-labels.md)), but not how much they matter, and each repository labels its issues differently. The owner asked for a skill that manages, tags and triages issues, present in every repository. Where does it live, and how does it mark what matters?

## Considered Options

* One skill written in Sheridan.Skills, with a copy in each repository
* The Sheridan.Skills plugin alone
* A separate skill in each repository

## Decision Outcome

Chosen option: "One skill written in Sheridan.Skills, with a copy in each repository", because the skill then loads wherever a repository is checked out, including where the plugin is not installed, and the rules stay the same everywhere.

The repositories are Sheridan.Skills, which holds the source, and Sheridan.Aspire.Pulumi, Sheridan.Typespec.Aspnet and Sheridan.Aspire.Platform, which each hold a copy.

* Each open issue has one type label and, unless it is a question, one of `priority:high`, `priority:medium` and `priority:low`.
* The version, `backlog`, `area:*` and `type:*` labels keep their meaning. Which version an issue goes in stays the owner's choice.
* The skill adds and corrects labels without asking. It asks before it closes, comments on or assigns an issue.

### Consequences

* Good, because the most important open issues can be listed with one filter.
* Bad, because a change to the skill has to be copied to each repository by hand.
* Neutral, because the priority labels are created the first time the skill needs them.

## More Information

The owner asked for the skill on 2026-12-22. The agent chose the copies and the priority labels, and drafted the options.
