---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Keep the structural differences of the served OpenAPI document

## Context and Problem Statement

The OpenAPI document the server serves is ASP.NET Core's own, completed by a transformer with what handlers do not show ([ADR 0077](0077-describe-operations-with-metadata-and-a-transformer.md)). It differs from the one `@typespec/openapi3` writes from the same spec in eleven ways, listed on the [Minimal API page](https://github.com/two4suited/Sheridan.Typespec.Aspnet/blob/main/website/src/content/docs/minimal-api.md#openapi) ([issue 194](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/194), what is left of [issue 117](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/117)). Should each be removed, or kept and recorded?

## Considered Options

* Keep all eleven, record them, and take any one as an issue of its own when someone needs it
* Remove the cheap ones now and keep the rest
* Remove all eleven by rebuilding the document from the model, as `@typespec/openapi3` does

## Decision Outcome

Chosen option: "Keep all eleven, record them, and take any one as an issue of its own when someone needs it", because none changes how the server behaves, and removing them all means a second document generator that must follow `@typespec/openapi3` as it changes, which [ADR 0077](0077-describe-operations-with-metadata-and-a-transformer.md) rejected when it chose ASP.NET Core's document. Removing one later is not a breaking change, as the [compatibility policy](https://github.com/two4suited/Sheridan.Typespec.Aspnet/blob/main/website/src/content/docs/compatibility.md) lets the document move closer to `@typespec/openapi3`.

The differences stay:

1. Operations sharing a verb and route appear once, with the id of one of them.
2. A property encoded as a duration in `int32` or `float32` shows `int64` or `double`.
3. A `decimal128` or `numeric` shows the format `decimal`.
4. Dates in a list header show `http-date`, as the server writes them.
5. A parameter or response the generated code adds writes its schema in place, where `@typespec/openapi3` refers to a component.
6. A union response is a component of its own.
7. The cases of request and merge-patch copies of a discriminated union are named differently ([ADR 0122](0122-describe-discriminated-unions-with-the-transformer.md)).
8. The sign-in of operations sharing a route is that of one of them.
9. An optional property of a body other than a merge patch allows `null`, whatever its type.
10. A parameter or header typed `| null` does not allow `null`, as it cannot carry one.
11. Constraints on held values, such as list items and dictionary values, are not described.

### Consequences

* Good, because the document stays ASP.NET Core's, and the transformer only adds what handlers do not show.
* Bad, because a client generated from the served document can differ in these details from one generated from the document of `@typespec/openapi3`.

## Pros and Cons of the Options

### Remove the cheap ones now and keep the rest

* Good, because the two documents would match a little more.
* Bad, because each needs the transformer to override ASP.NET Core's output for a detail no one has asked for. Deferred, not rejected: take one as an issue of its own.

### Remove all eleven by rebuilding the document from the model

* Good, because the two documents would match.
* Bad, because it is a second generator to maintain, and the document would no longer be what ASP.NET Core serves for the handlers.

## More Information

The owner asked for the issues of version 1.6 to be done without asking about each; this is the choice made for #194. The Minimal API page keeps the list.
