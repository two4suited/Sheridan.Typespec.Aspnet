---
title: Streaming
description: JSON Lines and server-sent events.
---

A stream is a body of many values, sent one after another. TypeSpec has two: `JsonlStream<T>` of JSON Lines, in `@typespec/http/streams`, and `SSEStream<Events>` of server-sent events, in `@typespec/sse`. In your service, each is an `IAsyncEnumerable<T>`: a request's, which you read, or a response's, which you give.

JSON Lines need the `@typespec/streams` package:

```shell
npm install --save-dev @typespec/streams
```

Server-sent events need `@typespec/sse`, which brings the packages it depends on:

```shell
npm install --save-dev @typespec/sse
```

## JSON Lines

```typespec
@post send(stream: JsonlStream<Info>): Count;
@get receive(): JsonlStream<Info>;
```

```csharp
Task<LinesSendResult> SendAsync(
    string contentType, IAsyncEnumerable<Info> body, CancellationToken cancellationToken);
// ...
return new LinesReceiveResult.Ok(Lines());
```

A request's lines are read as you ask for them, one JSON value on each line, with blank lines skipped. A request of another content type is refused with a `415`. A line that is not an `Info`, or is `null` where the type does not allow it, ends the sequence with a `400`: constraints on the values of a line, such as `@minLength`, are not checked, because the checks that would do so are not safe to trim and ASP.NET Core's validation does not find a type that only a stream holds ([ADR 0179](/decisions/0179-carry-event-id-and-retry-and-describe-events-in-the-document/)): check them in your service. A response is written a line at a time, as your sequence gives them, with a newline after each, as `application/jsonl`.

## Server-sent events

```typespec
@events
union ResponseEvents {
  @Events.contentType("application/json") created: Created,
  @Events.contentType("application/json") delta: Delta,
  @Events.contentType("text/plain") @terminalEvent "[DONE]",
}

@get receive(): SSEStream<ResponseEvents>;
```

The events of each operation are a generated union, `<Group><Operation>Event`, as `FeedReceiveEvent` for `receive` of the interface `Feed`, with a case for each of the union's, named for it:

```csharp
yield return new FeedReceiveEvent.Created(new Created { Id = "resp_1" });
yield return new FeedReceiveEvent.Delta(new Delta { Text = "Hello" });
yield return new FeedReceiveEvent.Done();
```

Each is written as an event: `event: created` and `data:` with the JSON of the case, or the text of a `text/plain` one. A case with no name is a message, and is written with no `event:` line. A case that is a text, such as `"[DONE]"`, has no value, and sends that text. After a `@terminalEvent` the stream ends, and what the service gives next is not sent. A `@data` property of a case sends only it. Data of several lines is sent as several `data:` lines. A model, list, dictionary, `unknown`, `bytes` with no `@encode`, or a union holding one of these cannot be the data of an event that is not JSON.

Values that are not models, such as `JsonlStream<Seconds[]>` or an event that holds a list, are read and written [as their `@encode` says](/minimal-api/#bodies-that-are-not-models).

## Id and retry

Each event has an `Id` and a `Retry`, which are not sent unless you set them:

```csharp
yield return new FeedReceiveEvent.Delta(new Delta { Text = "Hello" })
{
    Id = "event-7",
    Retry = TimeSpan.FromSeconds(5),
};
```

They are written as `id:` and `retry:` (in whole milliseconds), before `event:`. An `Id` with a line break, or a negative `Retry`, is a fault that cuts the response short. To resume a stream, declare the header on the operation, and your service is given it:

```typespec
@get receive(@header("Last-Event-ID") lastEventId?: string): SSEStream<ResponseEvents>;
```

## When the client leaves

A response is not buffered, so each value reaches the client as it is given. When the client disconnects, the token that the service is given, and the one it passes to its sequence with `[EnumeratorCancellation]` or `WithCancellation`, is cancelled, and the sequence is disposed, so a `finally` block of the service runs. Write the sequence to stop when its token is:

```csharp
async IAsyncEnumerable<Info> Lines([EnumeratorCancellation] CancellationToken cancellationToken)
{
    try
    {
        while (true)
        {
            yield return await next.ReadAsync(cancellationToken);
        }
    }
    finally
    {
        // The client left, or the stream ended.
    }
}
```

## Limits

- A client cannot send server-sent events, and an operation gives one stream of events, which is reported as an error otherwise.
- JSON is written compactly, and a response that ends with a value ends with a newline.
- A request that is read while the response is written, as an echo is, cannot be answered `400` for a bad line: the response has begun, so it is cut short. A request body is limited by Kestrel (`MaxRequestBodySize`, 30 MB by default), which also ends a long upload, and a line is read whole. A line of only spaces is a `400`.
- A stream cannot be spread into a model to add headers (`...SSEStream<E>`): extend it with `model X is SSEStream<E> { ... }`. Two streams of events in one operation, as a response of one status and another, are an error.
- The served OpenAPI document describes the events of server-sent events with an `itemSchema`, as `@typespec/openapi3` does, and keeps the `string` schema beside it. A document written as 3.0 or 3.1 has no `itemSchema`. JSON Lines are described as a `string`.
- The scenarios of the HTTP specs for `id`, `retry` and `reconnect` still fail, as they compare the bytes of the stream: see [conformance](/conformance/).
- A stream is a sequence, not an `Optional`: a `204` is another case of the result.
- With [mocks](/quick-start/), a stub gives a stream that is empty.

The [ADR](/decisions/0177-stream-json-lines-and-server-sent-events-as-sequences/) says why. [Conformance](/conformance/) lists what the HTTP specs expect that these do not.
