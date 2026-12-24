---
title: Files
description: Upload and download files as streams, and limit their size.
---

A body that is a TypeSpec `Http.File` is a `FileContent` in your service, in both styles. Its contents are a stream, so a large file is not held in memory.

```typespec
import "@typespec/http";
import "sheridan-typespec-aspnet";

using Http;
using AspNet;

model Png extends File<"image/png"> {}

@route("/images")
interface Images {
  @post
  @maxRequestBodySize(100000000)
  upload(@query name: string, @bodyRoot image: Png): void;

  @get @route("/{name}") download(@path name: string): Png;
}
```

```csharp
public async Task<ImagesUploadResult> UploadAsync(
    string name, FileContent image, CancellationToken cancellationToken)
{
    await using var saved = File.Create(PathFor(name));
    await image.Content.CopyToAsync(saved, cancellationToken);
    return new ImagesUploadResult.NoContent();
}

public Task<ImagesDownloadResult> DownloadAsync(string name, CancellationToken cancellationToken) =>
    Task.FromResult<ImagesDownloadResult>(
        new ImagesDownloadResult.Ok(new FileContent(File.OpenRead(PathFor(name))) { FileName = name }));
```

A name from a caller is not safe as a file path. Check it, or store files under names of your own.

## Uploads

- `Content` is the request body as it arrives. Read it once, while the request is served, and asynchronously.
- `ContentType` is the `Content-Type` sent. A `File` of given types, such as `Png`, refuses others, and a request naming none, with 415. A plain `File` takes any.
- `FileName` is null, as TypeSpec sends no name with a request. Declare a parameter if you need one.
- An optional file is null when the request has neither a content type nor a body. A body sent in chunks counts.

## Downloads

- The response copies `Content` from its current position. A stream that can seek sends its length. It is disposed when the request ends, also when it could not be sent.
- `ContentType` replaces the type of the spec, which is sent when it is null: the first the spec names, or `application/octet-stream` (`text/plain` for a textual file). For a `File` of given types it must be one of them, or the request fails.
- `X-Content-Type-Options: nosniff` is sent. A plain `File` sends whatever type you give, so do not pass on a type a caller chose, such as `text/html`, unchecked.
- When one status has files of several types, they share a case: set `ContentType` for any but the first.
- `FileName` sends `Content-Disposition: attachment`, with the name escaped.
- Once the response has started, a failure to read the stream cannot change its status: the connection is cut.

## Textual files

A `File<ContentType, string>` is a stream too. Read it as text with a `StreamReader`.

## Files inside JSON

A `File` that is a property of a JSON body, or a body sent as `application/json`, is an ordinary model with `contentType`, `filename` and base64 `contents`, held in memory.

## Size limits

Kestrel takes request bodies of up to about 28 MiB. `@maxRequestBodySize(bytes)` sets another limit for one operation. The limit is checked as the body is read, so your service is called first: its read fails at once when the request says it is too long, and otherwise when it passes the limit. Let that exception through, and the request is answered with 413. To change the limit of every operation, configure Kestrel in your host. A proxy or IIS in front of it has limits of its own.

## Multipart bodies

A body of `@multipartBody` and `HttpPart<T>` parts is a record of its own, with a property for each part, named `<Group><Operation>Parts`:

```typespec
@post upload(
  @header contentType: "multipart/form-data",
  @multipartBody parts: {
    name: HttpPart<string>;
    meta: HttpPart<Meta>;
    picture: HttpPart<Png>;
    tags?: HttpPart<string>[];
  },
): void;
```

```csharp
public sealed record UploadsUploadParts
{
    [JsonPropertyName("name")] public required string Name { get; init; }
    [JsonPropertyName("meta")] public required Meta Meta { get; init; }
    [JsonPropertyName("picture")] public required FileContent Picture { get; init; }
    [JsonPropertyName("tags")] public string[] Tags { get; init; } = [];
}
```

| A part of | Is read as | Property |
|---|---|---|
| `string`, a number, a boolean, a date or an enum | text, as a query value is | that type |
| a model, a list or a dictionary | JSON, sent as a field or as a file of any type | that type |
| a `File` | a file, whose content type must be one the spec names | `FileContent`, with its `ContentType` and the `FileName` that was sent |
| `bytes` with no `@encode`, or not sent as `text/plain` | a file, read into memory | `byte[]` |
| `HttpPart<T>[]` | each part of the name | an array |
| an optional part | the part, or nothing | `T?`, or an empty array for a list |

A part that is not a model, such as `HttpPart<Seconds[]>`, is read [as its `@encode` says](/minimal-api/#bodies-that-are-not-models). A `bytes` part with an `@encode` is decoded when it is sent as `text/plain`, which is its default, and is otherwise read as it is sent.

Names, the number of parts and content types are as the spec says. A request that is not `multipart/form-data` is answered `415`, as is a file of another content type than the part names. A part that is missing, sent twice where the spec says once, or cannot be read as its type, is answered `400` with a problem. A part the spec does not name is ignored.

The form is read whole before your service is called: ASP.NET Core holds each file in memory up to a limit and then in a file it removes at the end of the request, so a large file is not streamed as a [file body](#uploads) is. Its limits are those of `FormOptions`, which your host can change. Any website can make a browser send a form, so these operations [refuse cross-site requests](/minimal-api/#cross-site-requests), which also covers what an antiforgery token would.

A file or `bytes` part must be sent with a filename, which ASP.NET Core needs to take it for a file: one sent without is answered `400`. A JSON or text part sent as a file is read in the character set of its content type. In both styles, a body that cannot be read, such as one that ends early, or that passes a form limit of ASP.NET Core, is answered `400` with a problem without errors, and one larger than the server takes is answered `413`.

A constraint on the value of a part, such as `@maxLength` on the scalar it holds or `@minValue`, and those on the properties of a model it holds, are checked as those of other values are, and a part that breaks one is answered `400` with a problem that names the part. The first part that breaks one is named, where the other values of a request are all listed. A literal part, such as `HttpPart<"fast">`, is read as its type and not compared with the literal, as a literal parameter is not. A part of a union is read as JSON when every case is a model, a list or a dictionary.

Reported as errors, as nothing can read them from the form ASP.NET Core makes: parts with headers of their own, parts of an unnamed tuple, two parts of one name, parts of a union that has a scalar case, and parts of a nullable type or `multipart/mixed`. A file sent without a filename is answered `400`. [ADR 0180](/decisions/0180-check-the-values-of-multipart-parts-and-record-what-the-form-cannot-read/) says why for each, and [ADR 0176](/decisions/0176-read-multipart-bodies-from-the-form-into-a-record/) how the parts are read.
