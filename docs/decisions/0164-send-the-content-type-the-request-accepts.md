---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Send the content type the request accepts

## Context and Problem Statement

A response with several content types was sent as the first that names no wildcard, a trade-off of [ADR 0074](0074-answer-with-aspnet-result-types.md) ([issue 250](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/250)). A client asking for `application/vnd.demo+json` or `text/plain` could not get it, in either style. How is the type chosen?

## Considered Options

* Choose from the `Accept` header of the request, in a generated helper
* Let the service choose the content type
* Keep sending the first

## Decision Outcome

Chosen option: "Choose from the `Accept` header of the request, in a generated helper", because the service need not know about HTTP and the spec already lists the types.

`ResponseContent.Choose` in `Responses/Results.cs` picks, of the types the response names without a wildcard, the one the request accepts with the highest quality, preferring an exact name to `type/*` and that to `*/*`, and then the earlier in the spec. A type given quality 0, a missing header, or no match gives the first, as before; the server never answers 406. Text adds `charset=utf-8` where the type names none. A response with one type is written as it was. The body is written as its first format says: types of one kind, such as several JSON or several text types, are the case this serves, and one body is not written as JSON for one type and XML for another. This replaces only the last decision of ADR 0074; its other decisions stand.

### Consequences

* Good, because the content type follows the request, in Minimal APIs and controllers.
* Good, because a response with one type is unchanged.
* Bad, because the OpenAPI document still names the first type of a response.
* Bad, because a spec offering JSON and XML for one response is still written in one format.

### Confirmation

`test/dotnet/results.Tests` sends several `Accept` headers to `/out/kinds` and `/out/lines` in all three styles.

## Pros and Cons of the Options

### Let the service choose the content type

* Good, because the service has full control.
* Bad, because every handler would repeat the negotiation, and its result type would carry a type the spec already lists.

### Keep sending the first

* Bad, because a client cannot get any other type the spec offers.

## More Information

Supersedes the last decision of [ADR 0074](0074-answer-with-aspnet-result-types.md), which is marked as amended, not superseded.
