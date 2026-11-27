---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Declare our decorators in the `AspNet` namespace

## Context and Problem Statement

The project adds authorization decorators that TypeSpec does not provide (#36, #37). Specs bring them into scope with `using`. Which TypeSpec namespace should hold them?

## Decision Drivers

* Short to write in specs
* No confusion with Microsoft's own libraries

## Considered Options

* `AspNet`
* `ServerAuth`
* `TypeSpec.AspNet`

## Decision Outcome

Chosen option: "`AspNet`", because it is short, matches the package name and stays outside the `TypeSpec.*` root.

```typespec
import "typespec-aspnet";

using AspNet;
```

### Consequences

* Good, because the namespace and package name are easy to associate.
* Bad, because the name ties the decorators to one framework if another server emitter wants to reuse them.

## Pros and Cons of the Options

### `AspNet`

* Good, because it is short.
* Bad, because it is framework-specific.

### `ServerAuth`

* Good, because it is framework-neutral and could be reused by other server emitters.
* Bad, because it covers only authorization, leaving no obvious home for other decorators.

### `TypeSpec.AspNet`

* Good, because it follows the style of TypeSpec's libraries.
* Bad, because `TypeSpec.*` is used by Microsoft's libraries, so it would look official.
