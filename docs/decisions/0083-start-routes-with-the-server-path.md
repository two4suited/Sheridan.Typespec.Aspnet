---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Start routes with the server path

## Context and Problem Statement

With `@server("/api/v3")`, clients of the spec call `/api/v3/pet/1`, but the generated server answered only `/pet/1`, and nothing said so ([issue 125](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/125)). Should a server URL path prefix the routes?

## Considered Options

* Start routes with the path every server shares
* Keep routes at the root and warn
* Add an emitter option for the prefix

## Decision Outcome

Chosen option: "Start routes with the path every server shares", because the server then answers where the spec tells clients to call.

A path is taken from each `@server` URL. A URL not starting with `/` starts with its host, or a parameter standing for one. When every path is the same and holds no parameter, each route starts with it. Otherwise routes start at the root, with the warning `server-path-ignored`. A final `/` is dropped.

### Consequences

* Good, because a spec's clients reach the generated server without host changes.
* Bad, because a server whose routes were at the root moves, and a host or proxy that already added the path now has it twice.
* Bad, because servers with different paths, such as a local one without a path, get no prefix.
* Neutral, because routes added to the host stay where they were, as does the OpenAPI document, whose paths now include the server path.

### Confirmation

Route tests cover each form of server URL.

## Pros and Cons of the Options

### Start routes with the path every server shares

* Good, because nothing needs configuring in the usual case.
* Bad, because a spec cannot declare a path that a proxy removes without getting the prefix.

### Keep routes at the root and warn

* Good, because hosting stays with the host.
* Bad, because each host has to add the path.

### An emitter option

* Good, because nothing moves unless asked.
* Bad, because the path is then written twice.

## More Information

The owner chose to start routes with the path on 2026-11-28. The agent proposed how URLs are read.
