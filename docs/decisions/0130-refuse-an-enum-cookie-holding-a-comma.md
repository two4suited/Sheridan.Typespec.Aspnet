---
status: superseded by [0149](0149-refuse-every-declared-cookie-holding-a-comma.md)
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Refuse an enum cookie holding a comma

## Context and Problem Statement

A cookie such as `color=red,dark-blue` is accepted, although only declared enum values are taken elsewhere ([issue 253](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/253)). RFC 6265 allows no comma in a cookie value, and ASP.NET Core leaves such a cookie out of `Request.Cookies`. An optional one is then read as not sent, and the service is given nothing or the default. How is it refused?

## Considered Options

* Look in the `Cookie` header for a comma in each cookie holding an enum
* Read every cookie from the header with a parser of our own
* Refuse every cookie of an operation that holds a comma

## Decision Outcome

Chosen option: "Look in the `Cookie` header for a comma in each cookie holding an enum", because it changes only what the issue asks for and leaves the reading of cookies to ASP.NET Core.

* The generated `Parameters.EnumCookie` answers 400 when a pair of the cookie's name, in any letter case, has a comma in its value.
* It applies to an operation's cookie typed as an enum, a union of values written as one, or an enum member.
* Cookies of other types, and lists in cookies, are read as before: one sent with a bare comma is left out by ASP.NET Core ([issue 268](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/268)).
* Such a cookie cannot be read, so its refusal lists no errors. Where the request also breaks constraints, [ADR 0129](0129-run-hand-checks-in-aspnet-validation.md) has those listed first, as the cookie is read after validation, as an undeclared value is.

### Consequences

* Good, because a list of names no longer passes for a cookie that was not sent.
* Bad, because other cookies holding a bare comma are still read as not sent.

### Confirmation

`test/dotnet/binding.Tests` sends such cookies in both styles.

## Pros and Cons of the Options

### A parser of our own

* Good, because every value the header holds could be judged.
* Bad, because it replaces what ASP.NET Core does, and what it tolerates would change.

### Refuse every cookie with a comma

* Good, because no cookie would be silently left out.
* Bad, because it refuses requests that are accepted now, for values the issue does not concern.

## More Information

Proposed by the agent for [issue 253](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/253).
