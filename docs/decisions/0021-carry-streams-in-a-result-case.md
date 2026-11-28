---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Carry a streaming response in a result union case

## Context and Problem Statement

How does a streaming operation, such as server-sent events or JSON Lines, appear in a service interface?

## Considered Options

* The success case holds `IAsyncEnumerable<T>`
* The method returns `IAsyncEnumerable<T>`

## Decision Outcome

Chosen option: "The success case holds `IAsyncEnumerable<T>`", because the owner chose it.

### Consequences

* Good, because the status code is decided before the first item is sent.
* Neutral, because the service receives the request's cancellation token.

### Confirmation

The compiling sample is in [spikes/csharp-unions](../../spikes/csharp-unions/README.md). It shows server-sent events; JSON Lines is covered by [issue 48](https://github.com/two4suited/openapi.gen.serverside/issues/48).

## Pros and Cons of the Options

### The success case holds `IAsyncEnumerable<T>`

* Good, because every operation follows one pattern and errors known up front are typed.
* Bad, because failures after streaming starts cannot become another case.

### The method returns `IAsyncEnumerable<T>`

* Good, because the signature is simpler.
* Bad, because errors must be thrown as exceptions.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
