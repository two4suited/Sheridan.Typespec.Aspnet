---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Delete only listed files that are still generated

## Context and Problem Statement

A compile must remove generated files the spec no longer produces without ever removing a developer's file. Which files may it delete?

## Considered Options

* Listed in the manifest, still starting with the generated notice, and not reached through a link
* Everything listed in the manifest
* Every file in the folder that is not produced

## Decision Outcome

Chosen option: "Listed in the manifest, still starting with the generated notice, and not reached through a link", because it errs towards keeping files.

### Consequences

* Neutral, because a file kept this way is reported with a warning.
* Neutral, because an unreadable manifest, or one naming a path outside the folder, deletes nothing.

### Confirmation

`test/regeneration.test.ts` covers it. Added by [issue 20](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/20).

## Pros and Cons of the Options

### Listed in the manifest, still starting with the generated notice, and not reached through a link

* Good, because a replaced file or a link is not touched.
* Bad, because an edited file whose notice was removed must be deleted by hand.

### Everything listed in the manifest

* Good, because it is simple.
* Bad, because a file that took a generated file's name would be lost.

### Every file in the folder that is not produced

* Good, because no manifest is needed.
* Bad, because it would delete build output and anything else put there.

## More Information

The manifest is from the architecture; the agent proposed the extra checks. The owner accepted it on 2026-11-28.
