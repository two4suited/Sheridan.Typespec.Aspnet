---
status: accepted
date: 2026-12-05
decision-makers: Brian Sheridan
---

# Leave the problems of routing as ASP.NET Core writes them

## Context and Problem Statement

Problems of generated endpoints are sent as JSON whatever `Accept` says ([0138](0138-send-problems-as-json-whatever-accept-says.md)). The `404`, `405` and `415` that routing answers still follow `Accept`, also at the path of a generated route, which 0138 left uncovered ([issue 270](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/270)). Are they changed too?

## Considered Options

* Leave them as ASP.NET Core writes them
* Send them as JSON where the path matches a generated route

## Decision Outcome

Chosen option: "Leave them as ASP.NET Core writes them", because routing chooses an endpoint of its own for these, which does not say whose routes it turned down. Matching the path again would be a guess where routes of the host and of the API share one, and could change what the host's endpoints answer.

### Consequences

* Good, because what the host's developer wrote answers as before.
* Bad, because a caller that excludes JSON still gets text or nothing for a wrong method or content type at a generated route.
* Neutral, because no code changes.

### Confirmation

`LeavesOtherProblemsToFollowAccept` in `test/dotnet/results.Tests` sends a wrong method and a wrong content type to generated routes, with each `Accept` header. The tests of [0138](0138-send-problems-as-json-whatever-accept-says.md) also send requests to unknown addresses and to the host's own endpoints.

## Pros and Cons of the Options

### Send them as JSON where the path matches

* Good, because every failure at an address of the API would be answered alike.
* Bad, because it repeats routing's matching, and may take a request meant for the host.

## More Information

The owner chose this on 2026-12-05, closing issue 270. It settles what 0138 left uncovered.
