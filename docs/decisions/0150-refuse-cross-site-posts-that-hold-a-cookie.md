---
status: accepted
date: 2026-12-05
decision-makers: Brian Sheridan
---

# Refuse cross-site POSTs that hold a cookie

## Context and Problem Statement

[0140](0140-refuse-cross-site-requests-to-forms-and-cookie-keys.md) judged form operations and cookie API keys. A host that signs users in with cookies of its own could still receive a cross-site request on other operations that a browser sends without asking first ([issue 265](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/265)). Are those protected?

## Considered Options

* Judge their requests that hold a cookie
* Judge all their requests
* Leave them to the host

## Decision Outcome

Chosen option: "Judge their requests that hold a cookie", because a host's cookie sign-in is protected without writing anything, while a caller that sends no cookie, such as one with a token from another origin, is unaffected.

**Which operations**: a `POST` with no body, with a body that may be left out, with one that takes `text/plain` or a wildcard that includes it, or with one read by hand, which ASP.NET Core takes without a content type. A browser asks first before another site sends any other verb, a JSON body that must be there, an XML model, or a file of named types.

**Which requests**: those with a `Cookie` header that is not empty, whatever the cookies are named. Such a request is judged and refused as in 0140, with the same settings. For a `POST` of these kinds with a cookie API key, any cookie now counts, not only the key's.

### Consequences

* Good, because a host with cookies of its own is covered, and allows origins with the setting it already has.
* Bad, because a page of another origin that calls such a `POST` and sends any cookie, even one unrelated to signing in, is now refused until its origin is listed. Under [0124](0124-promise-compatibility-from-1-0.md) it closes a security hole, and is listed as breaking.
* Bad, because most specs have a `POST` of these kinds, so more generated servers hold the check, and their documents list the `403`.
* Bad, because credentials a browser sends by itself other than cookies, such as a remembered Basic password, do not have these requests judged.
* Neutral, because a `GET` that changes data is still judged only for a cookie key.

### Confirmation

`test/cross-site.test.ts` covers which operations are judged. `test/dotnet/binding.Tests` sends such requests in both styles.

## Pros and Cons of the Options

### Judge all their requests

* Good, because it does not depend on what a request holds.
* Bad, because every page of another origin that calls such a `POST` with a token would be refused until listed.

### Leave them to the host

* Good, because nothing changes.
* Bad, because a host has to find and guard each such operation.

## More Information

The owner chose this on 2026-12-05. The agent chose which operations qualify. It adds to 0140, and supersedes its consequence that an operation taking no form and no cookie key is not judged. The rest of 0140 stands.
