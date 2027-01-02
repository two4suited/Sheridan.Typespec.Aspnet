// Streams of JSON Lines and of server-sent events (ADR 0177): a service gives or is given a
// sequence, and what is written or read is one value after another.
import type { Program, Type } from "@typespec/compiler";
import { reportDiagnostic } from "../../lib.js";
import type { ApiModel, StreamBody, TypeRef } from "../../model/types.js";
import type { OperationName, ServiceName } from "../../naming/services.js";
import { isJson } from "./body-formats.js";
import { converterOf, isBytes, valueOptions } from "./encoded-bodies.js";
import type { TypeText } from "./services.js";
import { csharpFile, docComment, stringLiteral } from "./writer.js";

/** What a value is when it cannot be written as text, or undefined when it can. */
function notText(model: ApiModel, ref: TypeRef, encoded: boolean): string | undefined {
  if (ref.kind === "nullable") return notText(model, ref.type, encoded);
  if (ref.kind === "array") return "a list";
  if (ref.kind === "record") return "a dictionary";
  if (ref.kind === "unknown") return "a value of any type";
  // Bytes are text only in the encoding that the spec names (ADR 0132).
  if (!encoded && isBytes(model, ref)) return "bytes with no `@encode`";
  if (ref.kind !== "named") return undefined;
  const type = model.types.get(ref.id)!;
  if (type.kind === "model") return "a model";
  return type.kind === "union" && type.variants.some((v) => notText(model, v.type, encoded))
    ? "a union of values that are not text"
    : undefined;
}

/** True when an operation takes or gives a stream. */
export function holdsStreams(model: ApiModel): boolean {
  return model.services.some(({ groups }) =>
    groups.some((group) =>
      group.operations.some(
        ({ body, responses }) =>
          body?.kind === "stream" ||
          responses.some(({ contents }) => contents.some((c) => c.body?.kind === "stream")),
      ),
    ),
  );
}

/** The stream of events an operation gives, when it gives one. */
export function eventStream(operation: OperationName): StreamBody | undefined {
  for (const response of operation.operation.responses) {
    for (const content of response.contents) {
      if (content.body?.kind === "stream" && content.body.protocol === "sse") return content.body;
    }
  }
  return undefined;
}

/**
 * The union of the events of a stream and the writer that sends them, or undefined where there are
 * none or after reporting what cannot be generated.
 */
export function renderEvents(
  program: Program,
  model: ApiModel,
  rootNamespace: string,
  service: ServiceName,
  operation: OperationName,
  typeOf: TypeText,
): { path: string; content: string } | undefined {
  const stream = eventStream(operation);
  const names = operation.events;
  if (!stream?.events || !names) return undefined;
  const target: Type = operation.operation.source;
  const responses = operation.operation.responses
    .flatMap((response) => response.contents)
    .filter((content) => content.body?.kind === "stream" && content.body.protocol === "sse");
  if (responses.length > 1) {
    reportDiagnostic(program, {
      code: "unsupported-type",
      format: { kind: "more than one stream of events in an operation" },
      target,
    });
    return undefined;
  }

  const type = names.type.name;
  const json = `global::${rootNamespace}.Serialization`;
  const parameters = `global::${rootNamespace}.Requests.Parameters`;
  const sse = `global::${rootNamespace}.Streams.ServerSentEvents`;
  let valid = true;
  const cases: string[] = [];
  // What an event may carry besides its data (ADR 0179): `id:` and `retry:` lines.
  const envelope = [
    "    {",
    "        /// <summary>The <c>id</c> of the event, which a client sends back as <c>Last-Event-ID</c> when it reconnects.</summary>",
    "        public string? Id { get; init; }",
    "",
    "        /// <summary>How long a client waits before it reconnects, sent as <c>retry</c>.</summary>",
    "        public global::System.TimeSpan? Retry { get; init; }",
    "    }",
  ];
  const arms: string[] = [];
  stream.events.forEach((event, index) => {
    const member = names.members[index];
    const doc = docComment(event.doc, "    ");
    if (event.text !== undefined) {
      cases.push([...doc, `    public sealed record ${member}`, ...envelope].join("\n"));
      arms.push(
        [
          `                case ${type}.${member} foundCase:`,
          `                    await ${sse}.WriteAsync(response, ${event.name ? stringLiteral(event.name) : "null"}, ${stringLiteral(event.text)}, foundCase.Id, foundCase.Retry, cancellationToken);`,
          ...(event.terminal ? ["                    return;"] : ["                    break;"]),
        ].join("\n"),
      );
      return;
    }
    const data = event.type && typeOf(event.type, target, true);
    if (!data) {
      valid = false;
      return;
    }
    cases.push(
      [...doc, `    public sealed record ${member}(${data} Data)`, ...envelope].join("\n"),
    );
    // Other text than a string is written as a parameter or header is.
    const { encoded } = event;
    const converter = encoded && converterOf(rootNamespace, encoded);
    const asJson = isJson(event.contentType);
    const unwritable = !asJson && data !== "string" && notText(model, event.type!, !!encoded);
    if (unwritable) {
      reportDiagnostic(program, {
        code: "unsupported-type",
        format: { kind: `${unwritable} as the ${event.contentType} data of an event` },
        target,
      });
      valid = false;
      return;
    }
    const text = asJson
      ? `${json}.JsonValues.ToText(${"found"}Case.Data, ${valueOptions(model, rootNamespace, event.type!, data, encoded)})`
      : data === "string"
        ? "foundCase.Data"
        : `${parameters}.Write<${data}${converter ? `, ${converter}` : ""}>(foundCase.Data) ?? ""`;
    arms.push(
      [
        `                case ${type}.${member} foundCase:`,
        `                    await ${sse}.WriteAsync(response, ${event.name ? stringLiteral(event.name) : "null"}, ${text}, foundCase.Id, foundCase.Retry, cancellationToken);`,
        ...(event.terminal ? ["                    return;"] : ["                    break;"]),
      ].join("\n"),
    );
  });
  if (!valid) return undefined;

  const lines = [
    `/// <summary>The events of <c>${service.name}.${operation.method.replace(/^@/, "")}</c>.</summary>`,
    `public union ${type}(${names.members.map((member) => `${type}.${member}`).join(", ")})`,
    "{",
    cases.join("\n\n"),
    "}",
    "",
    `internal static class ${names.writer}`,
    "{",
    "    public static async global::System.Threading.Tasks.Task WriteAsync(",
    "        global::Microsoft.AspNetCore.Http.HttpResponse response,",
    `        global::System.Collections.Generic.IAsyncEnumerable<${type}> events,`,
    "        global::System.Threading.CancellationToken cancellationToken)",
    "    {",
    `        await ${sse}.BeginAsync(response, cancellationToken);`,
    "        await foreach (var found in global::System.Threading.Tasks.TaskAsyncEnumerableExtensions.WithCancellation(events, cancellationToken))",
    "        {",
    "            switch (found.Value)",
    "            {",
    ...arms,
    "                default:",
    '                    throw new global::System.InvalidOperationException("The service gave an event that is none of those of the stream.");',
    "            }",
    "        }",
    "    }",
    "}",
  ];
  return { path: names.type.file, content: csharpFile(service.namespace, lines.join("\n")) };
}

/** What every stream uses: results, writers and the reader of JSON Lines. */
export function renderStreams(rootNamespace: string, controllers: boolean): string {
  const json = `global::${rootNamespace}.Serialization`;
  const action = controllers
    ? `

/// <summary>A stream with any status, as an action result.</summary>
public sealed class StreamActionResult(
    int statusCode,
    string contentType,
    global::System.Func<global::Microsoft.AspNetCore.Http.HttpResponse, global::System.Threading.CancellationToken, global::System.Threading.Tasks.Task> write)
    : global::Microsoft.AspNetCore.Mvc.IActionResult,
        global::Microsoft.AspNetCore.Mvc.Infrastructure.IStatusCodeActionResult
{
    public int StatusCode { get; } = statusCode;

    int? global::Microsoft.AspNetCore.Mvc.Infrastructure.IStatusCodeActionResult.StatusCode => StatusCode;

    public global::System.Threading.Tasks.Task ExecuteResultAsync(
        global::Microsoft.AspNetCore.Mvc.ActionContext context) =>
        new StreamHttpResult(StatusCode, contentType, write).ExecuteAsync(context.HttpContext);
}`
    : "";
  return csharpFile(
    `${rootNamespace}.Streams`,
    `// Inside the namespace, so that a type of the spec named alike does not hide these.
using global::System;
using global::System.Collections.Generic;
using global::System.IO;
using global::System.Runtime.CompilerServices;
using global::System.Text;
using global::System.Text.Json;
using global::System.Threading;
using global::System.Threading.Tasks;
using global::Microsoft.AspNetCore.Http;

/// <summary>
/// A stream with any status and content type. It is written as the service gives it, and ends
/// quietly when the client has gone, which also ends what the service is enumerating.
/// </summary>
public sealed class StreamHttpResult(int statusCode, string contentType, Func<HttpResponse, CancellationToken, Task> write)
    : IResult, IStatusCodeHttpResult, IContentTypeHttpResult
{
    public int StatusCode { get; } = statusCode;

    int? IStatusCodeHttpResult.StatusCode => StatusCode;

    public string ContentType { get; } = contentType;

    public async Task ExecuteAsync(HttpContext httpContext)
    {
        httpContext.Response.StatusCode = StatusCode;
        httpContext.Response.ContentType = ContentType;
        // Each value is sent as it is given, and not held until the response is whole.
        httpContext.Features.Get<global::Microsoft.AspNetCore.Http.Features.IHttpResponseBodyFeature>()?.DisableBuffering();
        try
        {
            await write(httpContext.Response, httpContext.RequestAborted);
        }
        catch (OperationCanceledException) when (httpContext.RequestAborted.IsCancellationRequested)
        {
            // The client disconnected.
        }
    }
}${action}

/// <summary>Reads and writes JSON Lines: one JSON value on each line.</summary>
public static class JsonLines
{
    /// <summary>
    /// The values of a request, read as they arrive. A line that is not a value of the type, which
    /// is found as the service reads it, ends the sequence with a 400. Blank lines are skipped.
    /// </summary>
    public static async IAsyncEnumerable<T> ReadAsync<T>(
        HttpRequest request,
        JsonSerializerOptions options,
        [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        await foreach (var value in ReadNullableAsync<T>(request, options, cancellationToken))
        {
            // A line of null is not a value of a type that is not nullable.
            yield return value ?? throw new global::${rootNamespace}.Requests.UnreadableRequestException("A line of the stream is null.");
        }
    }

    /// <summary>As <see cref="ReadAsync{T}"/>, for a type whose values may be <c>null</c>.</summary>
    public static async IAsyncEnumerable<T> ReadNullableAsync<T>(
        HttpRequest request,
        JsonSerializerOptions options,
        [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        using var reader = new StreamReader(request.Body, Encoding.UTF8);
        while (await reader.ReadLineAsync(cancellationToken) is { } line)
        {
            if (line.Length == 0)
            {
                continue;
            }

            T? value;
            try
            {
                value = ${json}.JsonValues.FromText<T>(line, options);
                ${json}.Finite.Require(value);
            }
            catch (JsonException error)
            {
                throw new global::${rootNamespace}.Requests.UnreadableRequestException("A line is not JSON of the type the stream holds.", error);
            }

            yield return value!;
        }
    }

    /// <summary>Writes each value as a line, as the service gives it.</summary>
    public static async Task WriteAsync<T>(
        HttpResponse response,
        IAsyncEnumerable<T> items,
        JsonSerializerOptions options,
        CancellationToken cancellationToken)
    {
        await foreach (var item in items.WithCancellation(cancellationToken))
        {
            var line = ${json}.JsonValues.ToText(item, options);
            await response.WriteAsync(line + "\\n", Encoding.UTF8, cancellationToken);
            await response.Body.FlushAsync(cancellationToken);
        }
    }
}

/// <summary>Writes server-sent events.</summary>
public static class ServerSentEvents
{
    public static async Task BeginAsync(HttpResponse response, CancellationToken cancellationToken)
    {
        response.Headers.CacheControl = "no-cache";
        await response.Body.FlushAsync(cancellationToken);
    }

    /// <summary>
    /// One event: its id and retry, when it has them, its name, when it has one, and its data, a
    /// line for each of its lines.
    /// </summary>
    public static async Task WriteAsync(
        HttpResponse response,
        string? name,
        string data,
        string? id,
        TimeSpan? retry,
        CancellationToken cancellationToken)
    {
        var text = new StringBuilder();
        if (id is not null)
        {
            // A line break would end the field and begin another.
            if (id.AsSpan().IndexOfAny('\\r', '\\n') >= 0)
            {
                throw new InvalidOperationException("The id of an event has a line break.");
            }

            text.Append("id: ").Append(id).Append('\\n');
        }

        if (retry is { } wait)
        {
            // The client reads whole milliseconds.
            if (wait < TimeSpan.Zero)
            {
                throw new InvalidOperationException("The retry of an event is negative.");
            }

            text.Append("retry: ").Append((long)wait.TotalMilliseconds).Append('\\n');
        }

        if (name is not null)
        {
            text.Append("event: ").Append(name).Append('\\n');
        }

        // A lone carriage return ends a line too, to a client that reads events.
        foreach (var line in data.ReplaceLineEndings("\\n").Split('\\n'))
        {
            text.Append("data: ").Append(line).Append('\\n');
        }

        text.Append('\\n');
        await response.WriteAsync(text.ToString(), Encoding.UTF8, cancellationToken);
        await response.Body.FlushAsync(cancellationToken);
    }
}`,
  );
}
