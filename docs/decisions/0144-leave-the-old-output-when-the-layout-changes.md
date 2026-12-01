---
status: accepted
date: 2026-11-30
decision-makers: Brian Sheridan
---

# Leave the old output when the layout changes

## Context and Problem Statement

Turning `generated-folder` off leaves the old `<Name>.Generated/` folder and its manifest behind, and turning it on leaves the flat files. Does the emitter remove them?

## Considered Options

* Document that the developer deletes them
* Find the old manifest and delete what it lists

## Decision Outcome

Chosen option: "Document it", because the owner chose it: the emitter reads and deletes only in the folder it writes to.

### Consequences

* Good, because changing a setting never deletes files in another folder.
* Bad, because old files stay, and a project may compile them twice until they are deleted.

## Pros and Cons of the Options

### Document it

* Good, because it matches what happens when the output folder or project name changes.
* Bad, because it is a step by hand.

### Delete what the old manifest lists

* Good, because switching needs no cleanup.
* Bad, because it cannot find output when `emitter-output-dir` changed too.
