---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Write the host project to its own folder

## Context and Problem Statement

TypeSpec writes to `tsp-output/` by default, which is usually ignored by git. Developer code must not be created there unnoticed. Where does the host project go?

## Considered Options

* A separate `host-output-dir` option
* Warn when the host would land in the default folder
* Require `emitter-output-dir` to scaffold the host

## Decision Outcome

Chosen option: "A separate `host-output-dir` option", because the owner chose it.

### Consequences

* Good, because service code is not placed in an ignored folder.
* Neutral, because the default of `server/` in the TypeSpec project folder was added by the agent; the owner has not chosen a default.

### Confirmation

The option is defined in [issue 7](https://github.com/two4suited/openapi.gen.serverside/issues/7) and used by [issue 19](https://github.com/two4suited/openapi.gen.serverside/issues/19).

## Pros and Cons of the Options

### A separate `host-output-dir` option

* Good, because generated output stays in `tsp-output/` and developer code lives where chosen.
* Bad, because there is one more option and the projects refer to each other across folders.

### Warn when the host would land in the default folder

* Good, because there is nothing new to configure.
* Bad, because developer code could still be lost.

### Require `emitter-output-dir` to scaffold the host

* Good, because the choice is explicit.
* Bad, because a first run needs configuration.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
