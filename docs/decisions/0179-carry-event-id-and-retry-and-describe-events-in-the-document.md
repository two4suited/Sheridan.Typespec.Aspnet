---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Carry the id and retry of an event, describe events in the document, and leave the values of lines unchecked

## Context and Problem Statement

[ADR 0177](0177-stream-json-lines-and-server-sent-events-as-sequences.md) left three things out of streams, listed in [issue 329](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/329): the `id` and `retry` of an event with `Last-Event-ID`, the constraints on the values of the lines of a request, and the `itemSchema` of the events in the served OpenAPI document. What can be done about each?

## Decision Drivers

* Generated code must stay free of warnings under Native AOT and trimming ([ADR 0175](0175-support-native-aot-for-minimal-api-output.md)).
* The service writes typed values, not HTTP ([ADR 0177](0177-stream-json-lines-and-server-sent-events-as-sequences.md)).

## Considered Options

For the `id` and `retry` of an event:

* Optional `Id` and `Retry` properties on each event record, which the writer sends
* Give the service the response stream to write to
* Leave them out

For the values of lines:

* Check each line with `Validator.TryValidateObject`
* Check each line with ASP.NET Core's validation (`Microsoft.Extensions.Validation`), through a generated holder type of the line
* Leave them unchecked, and record why

For the document:

* Set `itemSchema` on the media type of the events, as `@typespec/openapi3` does
* Leave streams as `string`

## Decision Outcome

* **`id` and `retry`: optional properties on each event record.** Each case is `record Name(T Data) { string? Id { get; init; } TimeSpan? Retry { get; init; } }`, and a case with no data has the same two. The writer sends `id:` and `retry:` (whole milliseconds) before `event:`. An id with a line break, or a negative retry, throws `InvalidOperationException`, as either would end the field and begin another, and the response is cut short. An id with a NUL is sent as given. `Last-Event-ID` is read as any header is: the spec declares `@header("Last-Event-ID") lastEventId?: string` on the operation, and the service gets it as a parameter, so a service can resume. It is not added to operations that do not declare it, as that would change their interfaces. Chosen because it keeps the service typed, and nothing changes for a service that sets neither.
* **The values of lines: not checked, which stays a recorded limit.** `Validator.TryValidateObject` is the check the generated attributes are made for ([ADR 0141](0141-check-held-constraints-with-attributes.md)), but it and `ValidationContext` are marked `RequiresUnreferencedCode`: the Native AOT sample fails to build with IL2026 where it is used. ASP.NET Core's own validation is trim-safe, but it knows only the types of the parameters of endpoints, and a line type used only in a stream is not one, so it would find nothing. A generated holder type for each line type, marked `[ValidatableType]`, might make it find them; that depends on the source generator of the framework and is not tried here. Until then a line is checked to be JSON of its type, as before, and the service checks the rest.
* **The document: `itemSchema` on `text/event-stream`.** The schema is as `@typespec/openapi3` writes it: an object with `event` and `data` strings, requiring `event`, and a `oneOf` with a branch for each event, holding its `event` as a `const`, the `contentMediaType` of its data and its `contentSchema`, and for an unnamed terminal text the text as the `const` of `data`. The media type keeps its `string` schema too, which `@typespec/openapi3` does not write for 3.2 documents: where the document is written as 3.0 or 3.1, which have no `itemSchema`, that is all a client sees, and `@typespec/openapi3` also omits `itemSchema` there. JSON Lines stay `string`.

### Consequences

* Good, because a service can set the `id` and `retry` of events, and resume from `Last-Event-ID` where the spec declares the header.
* Good, because a document describes the events of a stream.
* Bad, because the scenarios of the HTTP specs that test `id`, `retry` and `reconnect` still fail: they compare the bytes of the stream, whose JSON is written compactly, and `invalid-retry` sends text that is no retry, which a `TimeSpan` cannot hold. `test/conformance/expected.json` is unchanged.
* Bad, because lines that break a constraint, such as `@minLength`, are accepted.
* Bad, because a document read as 3.0 or 3.1 has no `itemSchema`.

## Pros and Cons of the Options

### Give the service the response stream

* Good, because the service has all control.
* Bad, because the spec's types would not be checked ([ADR 0177](0177-stream-json-lines-and-server-sent-events-as-sequences.md)).

### `Validator.TryValidateObject`

* Good, because it is simple and checks what ASP.NET does.
* Bad, because it breaks trimming and Native AOT, which is supported.

### A generated holder with `[ValidatableType]`

* Good, because it would use the framework's trim-safe validation.
* Bad, because it needs a holder for each line type and a source generator that finds it: more than this issue should add without a use that asks for it.
