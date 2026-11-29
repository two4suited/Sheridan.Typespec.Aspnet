---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Warn of operations outside the service, and say what else is left out

## Context and Problem Statement

Every unsupported construct must report a diagnostic with a source location, with no silently dropped or loosely typed output ([issue 51](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/51)). Compiling specs built to find such cases showed that an operation declared outside every `@service` namespace is left out without a word. Some other things are left out on purpose. Which of them should be reported?

## Considered Options

* Warn of operations outside the service, and document what else is left out
* Make an operation outside the service an error
* Warn of everything left out, including unused types and overloads
* Report nothing, as `@typespec/openapi3` does

## Decision Outcome

Chosen option: "Warn of operations outside the service, and document what else is left out", because an operation is something a caller expects to be served, while the rest is normal in a correct spec.

* `operation-outside-service` is a warning. An operation of the project, not a library, is reported when no service holds it and no served operation reuses it with `is` or `extends`. Without a `@service` the whole spec is served.
* These are left out and not reported, and the diagnostics page says so: types no operation uses, an `@overload` on the route of its base, and properties typed `never`.
* A diagnostic about the spec points at a place in it. Where a type is written nowhere, such as `void`, it points at the property, parameter or operation that uses it.

### Consequences

* Good, because a forgotten namespace is seen when the spec is compiled.
* Good, because specs that keep shared operations for reuse stay quiet.
* Bad, because a spec that declares unserved operations on purpose gets a warning, which it can suppress. A build that treats warnings as errors then fails until it does.

### Confirmation

`test/diagnostics.test.ts` compiles each kind of construct and checks where its diagnostic points, and which operations are warned of.

## More Information

Proposed by the agent. Builds on [ADR 0109](0109-move-multipart-and-streaming-after-1-0.md), by which multipart bodies and streams stay errors. The owner accepted it on 2026-11-29.
