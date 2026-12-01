---
status: accepted
date: 2026-11-30
decision-makers: Brian Sheridan
---

# Write generated code into an existing project with two options

## Context and Problem Statement

The generated code always went to `<emitter-output-dir>/<Name>.Generated/` beside a generated project file. A solution with its own contracts project could not have the code written into it ([issue 276](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/276)). How is that allowed?

## Decision Drivers

* Defaults keep the output as it was
* Regeneration must never destroy developer code ([ADR 0010](0010-separate-generated-and-host-projects.md))

## Considered Options

* Two options, `generated-folder` and `generated-project`
* One option choosing a layout
* Leave it to a script of the developer

## Decision Outcome

Chosen option: "Two options", as the issue proposes: each part can be turned off alone, and both default to `true`. ADR 0010 stays the default. Turning them off puts generated and developer code in one project, which the developer asks for.

### Consequences

* Good, because no script has to move files and delete the project file.
* Bad, because a hand-written project must keep up with the packages that options and authentication schemes need.
* Bad, because the boundary between generated and developer files is only the manifest and the generated notice.

### Confirmation

Covered by `test/regeneration.test.ts`.

## Pros and Cons of the Options

### Two options

* Good, because either works without the other.
* Bad, because there are two settings to learn.

### One option choosing a layout

* Good, because there is one setting.
* Bad, because it ties the folder to the project file.

### Leave it to a script of the developer

* Good, because the emitter does not change.
* Bad, because each user keeps their own list of files, and an editor can load the temporary project file.

## More Information

The agent chose, following the proposal of the issue, and drafted this record.
