---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Send bytes in a text body as text only when they are encoded

## Context and Problem Statement

`bytes` sent as `text/plain` were read and written raw, even with an `@encode`. `@typespec/openapi3` describes such a body as Base64 text, with or without an `@encode`. When are the bytes of a body without JSON among its content types encoded?

## Considered Options

* Encode them in `text/plain` when the spec has an `@encode`, and otherwise send them raw
* Always send `text/plain` bytes as Base64
* Apply `@encode` to bytes of every content type

## Decision Outcome

Chosen option: "encode them in `text/plain` when the spec has an `@encode`", because it does what the spec asks, and leaves specs that ask for nothing unchanged.

* `@encode("base64")` and `@encode("base64url")`, on the scalar or the `@body` property, make the body text.
* Without one, `text/plain` bytes are raw, as before.
* In every other content type without JSON, a body that is only bytes is binary, so an encoding does not apply, as `@typespec/openapi3` describes it. A body of bytes sent only as XML is still read whole.
* Bytes in a list or dictionary are text, so their encoding applies.

### Consequences

* Good, because only bodies that name an encoding change.
* Bad, because `text/plain` bytes without `@encode` are described as Base64 by `@typespec/openapi3`, while the server sends them raw.

## Pros and Cons of the Options

### Always send `text/plain` bytes as Base64

* Good, because it matches the document of `@typespec/openapi3`.
* Bad, because it changes the wire of specs with no `@encode`, which the issue does not ask for.

### Apply `@encode` to bytes of every content type

* Good, because an encoding is never ignored.
* Bad, because an image or other binary body would become text.

## More Information

Proposed by the agent for [issue 242](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/242). The owner accepted it on 2026-11-30.
