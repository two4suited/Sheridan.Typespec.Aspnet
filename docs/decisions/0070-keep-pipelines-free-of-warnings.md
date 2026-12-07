---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Keep pipelines free of warnings

## Context and Problem Statement

CI and release runs printed warnings that none of the checks failed on or listed as annotations, so they were seen only by reading logs. Some were faults in our setup, some came from dependencies, and the samples caused some on purpose. How are they kept from piling up?

## Considered Options

* Fix or silence each known warning, fail on new TypeSpec warnings, and track the rest in one open issue
* Keep a list of expected warnings and compare each run's output with it
* Track every warning in the issue and change nothing

## Decision Outcome

Chosen option: "Fix or silence each known warning, fail on new TypeSpec warnings, and track the rest in one open issue", because a log with no expected warnings makes a new one stand out.

* [Issue 109](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/109) belongs to no milestone and stays open. Superseded by [0156](0156-triage-the-issues-planned-for-no-version.md): it was closed on 2026-12-06.
* A sample suppresses each warning it causes on purpose with `#suppress`, and the sample and smoke compiles run with `--warn-as-error`.
* A warning that cannot be fixed here is silenced as narrowly as possible, with a comment saying why.

### Consequences

* Good, because a new TypeSpec warning fails the build, as C# and lint warnings already did.
* Neutral, because the documentation site build and the workflow logs can still warn without failing, and are checked by reading them.
* Bad, because a `#suppress` on a model also covers the same warning on its properties, so a new one there goes unnoticed.
* Bad, because a silenced warning has to be removed by hand once its cause is gone: the sitemap stand-in when the site is hosted, and `DEP0005` when [actions/download-artifact#484](https://github.com/actions/download-artifact/issues/484) is fixed.

### Confirmation

`npm run compile:samples` fails on an unsuppressed TypeSpec warning in any sample, and `npm run smoke`, part of `npm run check`, on one in `samples/placeholder`.

## Pros and Cons of the Options

### Fix or silence, fail on new TypeSpec warnings, track the rest

* Good, because it needs only compiler features, and each exception sits beside its cause.
* Bad, because `#suppress` lines add noise to the samples.

### Compare output with a list of expected warnings

* Good, because the samples stay unchanged.
* Bad, because it needs a script that parses compiler output and a list kept in step with the samples.

### Track only

* Good, because nothing changes.
* Bad, because new warnings are lost among old ones.

## More Information

The owner asked for the tracking issue and for its warnings to be fixed. The agent chose how, and drafted the options, pros and cons.
