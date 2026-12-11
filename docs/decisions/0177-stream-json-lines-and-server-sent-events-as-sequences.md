---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Stream JSON Lines and server-sent events as sequences

## Context and Problem Statement

[Issue 48](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/48) asks for `@typespec/http/streams`, `@typespec/sse` and `@typespec/events`: `IAsyncEnumerable` in services, SSE and JSON Lines on the wire, terminal events and cancellation, so that a client that disconnects ends the service's enumeration. [ADR 0021](0021-carry-streams-in-a-result-case.md) chose to carry a stream in a case of the result. Streams were reported as errors ([ADR 0109](0109-move-multipart-and-streaming-after-1-0.md)). What does a service give and receive, and how is each written?

## Considered Options

* `IAsyncEnumerable<T>` for JSON Lines, and a generated union of the events for server-sent events
* `IAsyncEnumerable<T>` of one event type with a name and a data string, for server-sent events
* Give the service the response stream to write to

## Decision Outcome

Chosen option: "`IAsyncEnumerable<T>` for JSON Lines, and a generated union of the events for server-sent events", because a service gives typed values, as it does elsewhere, and the writing, the names and the ending stay in generated code.

* **JSON Lines.** A request's body is an `IAsyncEnumerable<T>` read as the service enumerates it (`Streams.JsonLines.ReadAsync`): a line is a JSON value, blank lines are skipped, and a line that is not a `T` is `400`. A response's `Body` is an `IAsyncEnumerable<T>`, written a line at a time and flushed (`application/jsonl`).
* **Server-sent events.** The union the spec lists with `@events` becomes `<Group><Operation>Event`, a C# union of records named for its cases (an unnamed case is `Message`, a text such as `"[DONE]"` is a record with no value, named for the text). A case with a value holds it as `Data`. A writer matches each event to its case and sends `event: <name>` and `data: <JSON, or the text of a text/plain case>`, a `data:` line for each line of the data. A `@terminalEvent` ends the stream after it is sent, and a `@data` property is all that its case sends.
* **Ending.** A response is not buffered. When the client disconnects, the request's cancellation token is cancelled, the writing stops, and the service's enumeration is disposed, as it is given that token, so its `finally` runs. A result that ends so is not an error.
* Only JSON Lines is read from a client. A stream of events sent by a client, and an operation with two streams of events, are reported as errors.
* Not generated: the `id` and `retry` of an event, and `Last-Event-ID`, which a typed event does not carry ([ADR 0179](0179-carry-event-id-and-retry-and-describe-events-in-the-document.md) adds them). Mocks give a stream with nothing in it.
* Both styles use one `StreamHttpResult`, which MVC wraps as an action result.

### Consequences

* Good, because a service writes `yield return` of typed values and ends when its token is cancelled, and the same code serves both styles.
* Good, because the values are written with the type information of the options, which Native AOT needs. The `aot` sample serves both streams from its native binary, with the empty streams of its stubs: the writing of values was not checked there.
* Bad, because the events cannot carry an `id` or `retry`, so a client cannot resume a stream, and the scenarios of the HTTP specs that test them are kept as differences.
* Bad, because the JSON written is compact, and the scenarios that compare the bytes of a stream with the spacing of their own mock (`{"desc": "one"}`) fail, as does a newline after the last value.

## Pros and Cons of the Options

### One event type with a name and a data string

* Good, because it is simple to write.
* Bad, because a service writes JSON by hand and names events by string, where the spec lists them.

### Give the service the response stream

* Good, because the service has all control, including `id` and `retry`.
* Bad, because the spec's types would not be checked, and the service would write HTTP, which the generated code is for.
