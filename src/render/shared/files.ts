// Files of requests and responses, which are streamed rather than held in memory (ADR 0108).
import { csharpFile } from "./writer.js";

/** What a service is given and gives for a file. */
export function renderFileContent(rootNamespace: string): string {
  return csharpFile(
    rootNamespace,
    `/// <summary>
/// A file of a request or a response. Its contents are a stream, so a large file is not held in
/// memory.
/// </summary>
/// <param name="Content">
/// In a request, the body as it arrives, which is read once and only while the request is served.
/// In a response, what is sent from its current position, after which it is disposed.
/// </param>
public sealed record FileContent(global::System.IO.Stream Content)
{
    /// <summary>
    /// The media type, such as "image/png". In a response, null sends the first the spec names.
    /// </summary>
    public string? ContentType { get; init; }

    /// <summary>
    /// The name a response offers the file under, which makes it a download. A request has none,
    /// unless the spec declares a parameter for it.
    /// </summary>
    public string? FileName { get; init; }
}`,
  );
}

/** Reading the file of a request, and answering with one. */
export function renderFiles(rootNamespace: string, controllers: boolean): string {
  const file = `global::${rootNamespace}.FileContent`;
  const action = controllers
    ? `

/// <summary>A response holding a file.</summary>
public sealed class DownloadActionResult(int statusCode, ${file}? file, string contentType)
    : global::Microsoft.AspNetCore.Mvc.IActionResult,
        global::Microsoft.AspNetCore.Mvc.Infrastructure.IStatusCodeActionResult
{
    public int StatusCode { get; } = statusCode;

    int? global::Microsoft.AspNetCore.Mvc.Infrastructure.IStatusCodeActionResult.StatusCode => StatusCode;

    public ${file}? File { get; } = file;

    public string ContentType { get; } = contentType;

    public global::System.Threading.Tasks.Task ExecuteResultAsync(
        global::Microsoft.AspNetCore.Mvc.ActionContext context) =>
        new DownloadHttpResult(StatusCode, File, ContentType).ExecuteAsync(context.HttpContext);
}`
    : "";
  return csharpFile(
    `${rootNamespace}.Responses`,
    `// Inside the namespace, so that a type of the spec named alike does not hide these.
using global::Microsoft.AspNetCore.Http;

/// <summary>A response holding a file, which is copied to it as it is read.</summary>
public sealed class DownloadHttpResult(int statusCode, ${file}? file, string contentType)
    : IResult, IStatusCodeHttpResult, IContentTypeHttpResult
{
    public int StatusCode { get; } = statusCode;

    int? IStatusCodeHttpResult.StatusCode => StatusCode;

    public ${file}? File { get; } = file;

    public string ContentType { get; } = file?.ContentType ?? contentType;

    /// <summary>
    /// Disposes the file with the request, however that ends, and refuses a content type the spec
    /// does not name. With no types given, any is sent.
    /// </summary>
    [return: global::System.Diagnostics.CodeAnalysis.NotNullIfNotNull(nameof(file))]
    public static ${file}? Held(HttpContext context, ${file}? file, params string[] types)
    {
        if (file is null)
        {
            return null;
        }

        context.Response.RegisterForDisposeAsync(file.Content);
        if (file.ContentType is { } sent && types.Length > 0 && !global::System.Array.Exists(types, type => Includes(type, sent)))
        {
            throw new global::System.InvalidOperationException(
                $"The file is of the type \\"{sent}\\", which the spec does not name.");
        }

        return file;
    }

    private static bool Includes(string type, string sent) =>
        global::Microsoft.Net.Http.Headers.MediaTypeHeaderValue.TryParse(sent, out var found)
        && !found.MatchesAllTypes
        && !found.MatchesAllSubTypes
        && found.IsSubsetOf(global::Microsoft.Net.Http.Headers.MediaTypeHeaderValue.Parse(type));

    public async global::System.Threading.Tasks.Task ExecuteAsync(HttpContext httpContext)
    {
        var response = httpContext.Response;
        response.StatusCode = StatusCode;
        if (File is null)
        {
            return;
        }

        var content = File.Content;
        try
        {
            response.ContentType = ContentType;
            // A browser must not take the bytes for another type than the one named.
            response.Headers.XContentTypeOptions = "nosniff";
            if (File.FileName is { } name)
            {
                // Escapes the name, which may come from a caller.
                var disposition = new global::Microsoft.Net.Http.Headers.ContentDispositionHeaderValue("attachment");
                disposition.SetHttpFileName(name);
                response.Headers.ContentDisposition = disposition.ToString();
            }

            if (content.CanSeek)
            {
                response.ContentLength = global::System.Math.Max(0, content.Length - content.Position);
            }

            await content.CopyToAsync(response.Body, httpContext.RequestAborted);
        }
        finally
        {
            await content.DisposeAsync();
        }
    }
}${action}`,
  );
}

/**
 * The expression giving a service the file of a request. `typed` is true when the spec names the
 * types a file may have, so a request must say which it sends.
 */
export function readFile(
  rootNamespace: string,
  request: string,
  optional: boolean,
  typed: boolean,
): string {
  const http = "global::Microsoft.AspNetCore.Http";
  const file = `new global::${rootNamespace}.FileContent(${request}.Body) { ContentType = ${request}.ContentType }`;
  // ASP.NET Core refuses another type, but takes a request that names none.
  const made = typed
    ? `${request}.ContentType is null ? throw new global::${rootNamespace}.Requests.UnreadableRequestException("The request names no content type.", 415) : ${file}`
    : file;
  if (!optional) return made;
  // A request with no body has no file. One sent in chunks has a body of a length not yet known.
  const body = `${request}.HttpContext.Features.Get<${http}.Features.IHttpRequestBodyDetectionFeature>()?.CanHaveBody`;
  return `${request}.ContentType is null && ${body} != true ? null : ${typed ? `(${made})` : made}`;
}
