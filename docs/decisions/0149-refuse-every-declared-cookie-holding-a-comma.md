---
status: accepted
date: 2026-12-05
decision-makers: Brian Sheridan
---

# Refuse every declared cookie holding a comma

## Context and Problem Statement

ASP.NET Core leaves a cookie holding a bare comma out of `Request.Cookies`. [0130](0130-refuse-an-enum-cookie-holding-a-comma.md) refused such an enum cookie only. Other cookies sent that way counted as not sent, so an optional one passed without its constraints being checked ([issue 268](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/268)). What happens to them?

## Considered Options

* Refuse every cookie an operation declares when it holds a bare comma
* Read every cookie from the header with a parser of our own
* Leave them counting as not sent

## Decision Outcome

Chosen option: "Refuse every cookie an operation declares when it holds a bare comma", because no value then passes as not sent, and reading cookies stays ASP.NET Core's.

* The generated `Parameters.Cookie`, which was `EnumCookie`, reads each cookie parameter, lists among them, and answers 400 when a pair of its name, in any letter case, has a comma in its value.
* A comma sent as `%2C` is read, as before.
* A cookie the operation does not declare is no concern of it. A cookie that signs a caller in is read by authentication, as before.

### Consequences

* Good, because a constraint on a cookie can no longer be skipped by sending a comma.
* Bad, because a request accepted before, with such a cookie read as not sent, is now refused. Under [0124](0124-promise-compatibility-from-1-0.md) it is a fix, listed as breaking.
* Bad, because a client that writes a cookie list with bare commas must encode them. Such a list was never read.
* Neutral, because the refusal lists no errors, as for an enum cookie before.

This supersedes 0130.

### Confirmation

`test/routes.test.ts` covers the generated reads. `test/dotnet/binding.Tests` and `validation.Tests` send such cookies in both styles.

## Pros and Cons of the Options

### A parser of our own

* Good, because the value could be read as sent.
* Bad, because it replaces what ASP.NET Core does, and accepts what RFC 6265 does not allow.

### Leave them

* Good, because no request is newly refused.
* Bad, because checks the spec declares can be skipped.

## More Information

The owner chose this on 2026-12-05.
