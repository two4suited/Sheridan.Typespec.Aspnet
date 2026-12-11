---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Generate a handler interface for each operation

## Context and Problem Statement

The emitter writes one interface for each group of operations, as `IWidgetsService` with a method for each operation ([ADR 0008](0008-one-service-interface-per-group.md)). Some teams keep one class for each use case, and would implement a small interface per operation instead ([issue 57](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/57)). What is the option, how does each interface look, and how does it relate to the group interface?

## Considered Options

* An option, `service-style: handlers`, that replaces the group interface with one interface per operation
* An option that writes both the group interface and the handler interfaces
* A separate decorator marking the operations that get a handler
* Leave it to the developer, who can implement the group interface by calling handler classes

## Decision Outcome

Chosen option: "An option that replaces the group interface with one interface per operation", because a single place says how a service is shaped, and the generated routes need only one thing to call.

* The option is `service-style`, with `service` (the default) and `handlers`.
* Each operation gets `I<Group><Operation>Handler`, as `IWidgetsReadHandler`, in the namespace of the group, with one method, `HandleAsync`. Its parameters, cancellation token and result union are those the method has with `service`, so the result types and everything written about them do not change.
* Nothing is written for the group, so no `I<Group>Service`. Each operation has a route class or controller of its own, named `<Group><Operation>Endpoints` or `<Group><Operation>Controller`, which asks for its handler alone, so a request builds the one handler it needs. The generated stubs, mocks, the registration lines the host holds, and the check that every handler is registered all follow, as each handler is named as a service of one operation.
* Everything else is shared: routes, binding, validation, authorization, `IRequestContext` and `IResourceAuthorizer`, and the OpenAPI document, which is written from the model and not from the interfaces.

The name `<Group><Operation>` is numbered, and reported, when it is taken, as every generated name is.

### Consequences

* Good, because it is a small change in what is named: one interface for each operation, and the rest of the generator is as before.
* Good, because a request resolves one handler, not a service holding the dependencies of every operation.
* Bad, because changing the option renames every interface and class a host wrote against, so it is chosen at the start, and the stubs of an existing host are not rewritten.
* Bad, because a group with many operations has as many route classes, not one.

## Pros and Cons of the Options

### Write both

* Good, because a host could move one operation at a time.
* Bad, because two contracts for one operation means two places to implement, and a rule for which one a route calls.

### A decorator marking operations

* Good, because a spec could mix the two shapes.
* Bad, because the shape of the code is a choice of the host, not of the API, and it needs a decorator, a rule for groups that mix them, and more names to claim.

### Leave it to the developer

* Good, because nothing is added.
* Bad, because the developer writes the delegating class, which is what the option removes.
