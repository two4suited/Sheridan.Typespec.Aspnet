---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Say when inheritance opens an operation

## Context and Problem Statement

The [security review](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/43) found that TypeSpec reads `@useAuth` for an operation taken with `extends` or `is` from places a writer may not expect. A namespace's `NoAuth` can open an operation whose interface declares a sign-in, with nothing said. And TypeSpec can give an operation the service's `NoAuth` although nothing around it allows anonymous calls, which wrote a server that answered `500`. What is done about each?

## Considered Options

* Warn where it opens an operation, and refuse the contradiction
* Apply every `@useAuth` the operation comes from, in our own way
* Document it only

## Decision Outcome

Chosen option: "Warn where it opens an operation, and refuse the contradiction", because the server then still means what TypeSpec and its OpenAPI say, while the shapes found to open an operation are told.

* `unapplied-authentication` warns when an operation is anonymous because of a namespace's `NoAuth`, and an interface it extends, the namespace around that interface, or what it copies with `is` declares authentication that asks for a sign-in. A `@useAuth` on the operation or its interface says what is meant, and silences it.
* `unapplied-requirement` warns when `is` leaves behind a requirement of the interface or namespace around the source, unless the operation has the same one.
* `unread-anonymous` is an error where TypeSpec offers `NoAuth` for an operation that ADR 0093 does not hold anonymous.

### Consequences

* Good, because the surprise is told at compile time.
* Bad, because a spec that means it must write one more decorator.

## Pros and Cons of the Options

### Apply every `@useAuth` the operation comes from, in our own way

* Good, because the nearest meaning of the writer might be honoured.
* Bad, because the server would differ from the OpenAPI TypeSpec writes for the same spec.

### Document it only

* Good, because there is nothing to build.
* Bad, because an operation could open unnoticed.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-29.
