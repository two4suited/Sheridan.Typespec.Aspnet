---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Refuse cross-site requests to form operations and cookie keys

## Context and Problem Statement

A page of any site can make a browser post a form to the server, and the browser adds its cookies. [ADR 0085](0085-read-form-and-xml-bodies-as-json.md) accepted forms and left a host with cookies to guard against this, and [ADR 0099](0099-judge-keys-and-passwords-with-a-validator-per-scheme.md) left cookie API keys to the application the same way ([issue 247](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/247)). What does the generated server do instead?

## Considered Options

* Refuse requests from other origins, judged by the `Sec-Fetch-Site` and `Origin` headers
* Require ASP.NET Core's antiforgery tokens
* Document the risk, with an example for the host

## Decision Outcome

Chosen option: "Refuse requests from other origins", because a new and an existing host are protected without writing anything, clients that are not browsers are unaffected, and no client has to fetch a token. No antiforgery tokens are used.

**Which operations**, in both styles:

* Those declaring a body of `application/x-www-form-urlencoded` or `multipart/form-data`, whatever else they take and however the caller signs in, so a host's own cookies are covered. Every request to them is judged, in any format.
* Those with a way to sign in that includes an API key in a cookie, even where another way, or `NoAuth`, is offered too. Every verb is judged, `GET` and `HEAD` included, as an operation may change state under any verb and a `SameSite=Lax` cookie goes with a link from another site.

**Which requests**, first match:

1. Neither header: accepted, so that other clients are unaffected. Current browsers send `Origin` with every request of another origin that is not a `GET` or `HEAD`.
2. An `Origin` the host lists: accepted.
3. `Sec-Fetch-Site`: accepted when `same-origin` or `none`, else refused. `same-site` is refused, as a sibling subdomain may be in other hands and `SameSite` cookies do not stop it.
4. Otherwise `Origin`: accepted when its host and port are those of the request's `Host`. The scheme may differ only as when a proxy ends HTTPS: an `http` origin is refused for a request that arrived over HTTPS. `null` is refused.

**The setting** is `CrossSiteRequestOptions`, read from the `CrossSiteRequests` section of configuration and changeable in code: `AllowedOrigins`, compared as text without regard to case or a final slash, and `Enabled`, `true` unless turned off. `null` is never matched against the list. The CORS policy is not consulted, as it says who may read an answer, and a policy allowing any origin would turn the protection off.

**A refusal** is a `403` problem like the server's other errors. It is made when the endpoint or action is about to run: after routing and authorization, so a caller who is not signed in is still answered `401`, and before the body is read. It does not depend on where middleware sits. The server logs the headers at information level.

### Consequences

* Good, because a form or a cookie key is no longer open to another site's page.
* Bad, because this breaks a page of another origin, a subdomain included, that called such an operation, even with CORS, until its origin is listed. A form operation is refused it also for JSON, and for callers using a token.
* Bad, because a link on another site to a `GET` signed in with a cookie key is refused.
* Bad, because behind a proxy that changes `Host`, a browser that sends no `Sec-Fetch-Site`, such as one using plain HTTP, is refused until the proxy's forwarded headers are applied or the public origin is listed.
* Bad, because a browser sending neither header is not protected, and over plain HTTP a link or image of another site sends neither with a `GET`.
* Bad, because an operation that takes no form and no cookie key is not judged, so a host with its own cookies still guards those itself, such as a `POST` without a body, one of `text/plain`, or a file body of any content type, which another site's form can send too.

### Confirmation

Emitter tests check which operations are protected. .NET tests of the `binding` and `auth` samples send the headers in both styles.

## Pros and Cons of the Options

### Antiforgery tokens

* Good, because it also protects browsers that send neither header.
* Bad, because every client, those that are not browsers included, would have to fetch and send a token, which the spec does not describe.

### Documentation only

* Good, because nothing changes for a host.
* Bad, because a host that does not read it stays open.

## More Information

Supersedes the part of [ADR 0085](0085-read-form-and-xml-bodies-as-json.md) that leaves a host signing users in with cookies to guard forms, and the part of [ADR 0099](0099-judge-keys-and-passwords-with-a-validator-per-scheme.md) that leaves cookie keys against cross-site requests to the application. The rest of both stands.

The owner decided that the server refuses cross-site requests to both kinds of operation by these two headers, with a setting to list origins or turn the check off, that clients sending neither header are unaffected, and that no antiforgery tokens are used. The agent decided the rest, including that `same-site` is refused and that safe verbs are not exempt.
