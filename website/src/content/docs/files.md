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

Multipart bodies are not generated yet.
