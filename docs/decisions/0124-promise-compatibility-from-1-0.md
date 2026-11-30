---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Promise compatibility from 1.0

## Context and Problem Statement

From 1.0 a breaking change raises the major version ([ADR 0059](0059-release-each-milestone-as-a-minor-version.md)). A generator has several surfaces: the spec it accepts, the code it writes, and how the server behaves. Which are promised, and what does a fix that changes behaviour count as?

## Considered Options

* Promise the spec, settings, the code developers write against and the wire, and allow fixes that correct them
* Promise byte-identical output within a major version
* Promise only the options and decorators

## Decision Outcome

Chosen option: "Promise the spec, settings, the code developers write against and the wire", because it covers what a developer and a client depend on, and still lets faults be fixed. The [compatibility page](../../website/src/content/docs/compatibility.md) is the policy.

* A fix to code that did not compile, contradicted the spec or was unsafe is not a major change, and is listed as breaking when it can be noticed.
* New warnings may appear in a minor version.
* Endpoint classes and controllers are not promised, even where a unit test calls them.
* Only the newest minor version gets fixes.

### Consequences

* Good, because most upgrades need no change of the developer's code.
* Bad, because a minor version can still break a build that turns warnings into errors, or a client that relied on a fault.
* Bad, because nothing checks the promise but review.

## Pros and Cons of the Options

### Promise byte-identical output

* Good, because an upgrade changes nothing.
* Bad, because no fault could be fixed before the next major version.

### Promise only the options and decorators

* Good, because the emitter stays free to change.
* Bad, because developers write code against what it generates.

## More Information

Proposed by the agent for [issue 53](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/53).
