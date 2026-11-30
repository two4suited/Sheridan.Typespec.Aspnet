---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Leave the service and token setting checks with `Map<Name>Api()`

## Context and Problem Statement

`Map<Name>Api()` makes two more startup checks: that every service is registered, and that every JWT bearer scheme says whose tokens to accept. With the authorization check run in every host ([ADR 0133](0133-check-authorization-as-the-app-starts.md)), should these run there too?

## Considered Options

* Leave them with `Map<Name>Api()`
* Run the token setting check as the app starts too
* Run all three as the app starts

## Decision Outcome

Chosen option: "Leave them with `Map<Name>Api()`", because skipping them lets no caller in: a scheme without settings refuses every token, and a request for a missing service fails. A host that maps only some routes may rightly leave out the rest's services and schemes, and would stop starting.

### Consequences

* Good, because a host that serves part of the API keeps working.
* Bad, because a host that maps the routes itself learns of these faults only from requests.

## Pros and Cons of the Options

### Run the token setting check as the app starts too

* Good, because every host would be told at once.
* Bad, because it stops hosts that are safe today.

### Run all three

* Good, because every host would be checked alike.
* Bad, because a host serving some groups would have to register every service.

## More Information

Proposed by the agent for [issue 246](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/246).
