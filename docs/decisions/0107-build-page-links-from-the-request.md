---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Build page links from the request

## Context and Problem Statement

TypeSpec's paging decorators mark parameters and properties that are generated like any other. A service still has to write next and previous links. What helps it do so?

## Considered Options

* A generated helper that rewrites the query of the request, giving relative links
* A typed link builder for each list operation
* Absolute links from the request's scheme and host
* Nothing

## Decision Outcome

Chosen option: "A generated helper that rewrites the query of the request, giving relative links", because it serves links a spec declares parameters for and cursors it does not, and trusts no header for a host name.

* A spec with a `@list` operation gets `PageLinks`, with `With`, which replaces query values, and `QueryValue`, which reads one.
* `IRequestContext` gains `PathAndQuery`, escaped and starting with one `/`.

### Consequences

* Good, because a link cannot name another host.
* Good, because one helper covers every paging style, and a service stays free of ASP.NET Core types.
* Bad, because the developer writes wire names as text.
* Bad, because a hand-written `IRequestContext`, such as a fake in a test, must add the new member.
* Bad, because a client that needs absolute links does not get them.

## Pros and Cons of the Options

### A typed link builder for each list operation

* Good, because names and values are checked by the compiler.
* Bad, because it cannot write a cursor the spec does not declare, and each value needs its encoding written again.

### Absolute links from the request's scheme and host

* Good, because every client can follow them.
* Bad, because a wrong or forged host header would send clients elsewhere.

### Nothing

* Good, because there is nothing to maintain.
* Bad, because each service would escape and join query strings by hand.

## More Information

Proposed by the agent. Implements [issue 45](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/45). The owner accepted it on 2026-11-29.
