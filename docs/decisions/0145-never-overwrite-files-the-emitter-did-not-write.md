---
status: accepted
date: 2026-11-30
decision-makers: Brian Sheridan
---

# Never overwrite files the emitter did not write

## Context and Problem Statement

Generated files were written over whatever was there. In a folder the developer owns, a file of theirs may have the name of a file about to be generated. What does the compile do?

## Considered Options

* Report an error and write nothing, in every layout
* Warn, skip that file and write the rest
* Report an error only when `generated-folder` is `false`

## Decision Outcome

Chosen option: "An error in every layout", because the owner chose it. A file counts as generated when it starts with the generated notice ([ADR 0031](0031-head-generated-files-with-a-notice.md)), as for deletion ([ADR 0066](0066-delete-only-listed-files-that-are-still-generated.md)). Anything else, something unreadable, and a path that a link inside the output folder leads to or from report `file-not-generated`, and nothing is written or deleted. The manifest is not checked: its name is the emitter's own, and one that cannot be read is replaced after a warning, as before.

### Consequences

* Good, because no file of the developer is lost.
* Bad, because a generated file whose notice was removed, as by a formatter, or that an interrupted compile left cut off, now stops the compile until it is deleted.

### Confirmation

Covered by `test/regeneration.test.ts`, and `test/overwrite.test.ts` for links and folders.

## Pros and Cons of the Options

### An error in every layout

* Good, because one rule holds everywhere.
* Bad, because a compile that overwrote such a file before now fails.

### Warn and skip

* Good, because the rest is generated.
* Bad, because the C# may not build, or may build against the wrong type.

### An error only in the new layout

* Good, because the default layout does not change.
* Bad, because the default folder could still lose a file.
