---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Build a new emitter

## Context and Problem Statement

Microsoft's `@typespec/http-server-csharp` is alpha (0.58.0-alpha.34 when researched), emits controllers and has open compile and naming bugs. How should this project relate to it?

## Decision Drivers

* Control over the generated output
* Support for both Minimal API and controllers, a service layer and authorization

## Considered Options

* New emitter on the TypeSpec emitter framework and Alloy C#
* Fork the alpha
* Contribute upstream

## Decision Outcome

Chosen option: "New emitter on the TypeSpec emitter framework and Alloy C#", because the owner chose it.

### Consequences

* Good, because design choices are not limited by existing code.
* Bad, because it is not yet confirmed that Alloy C# can emit C# unions.

### Confirmation

The spike in [issue 5](https://github.com/two4suited/openapi.gen.serverside/issues/5) tests the foundation. Known alpha bugs become regression tests in [issue 50](https://github.com/two4suited/openapi.gen.serverside/issues/50).

## Pros and Cons of the Options

### New emitter on the TypeSpec emitter framework and Alloy C#

* Good, because we control the output.
* Good, because it uses the same foundation as Microsoft's emitter, which stays useful as a reference.
* Bad, because everything has to be built.

### Fork the alpha

* Good, because it is a faster start, and it is MIT licensed.
* Bad, because its design and bugs come with it.

### Contribute upstream

* Good, because there is no separate package to maintain.
* Bad, because upstream review sets the pace.

## More Information

The owner chose from the options offered. The agent drafted the context, drivers, pros and cons.
