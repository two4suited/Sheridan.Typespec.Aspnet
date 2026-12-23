using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using Files;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Files.Tests;

/// <summary>Lets a test see the first bytes of one side arrive before the other side ends.</summary>
public sealed class Gate
{
    public TaskCompletionSource Opened { get; private set; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>The last file a service answered with that a test watches.</summary>
    public Stream? Sent { get; set; }

    public void Reset() => Opened = new(TaskCreationOptions.RunContinuationsAsynchronously);
}

/// <summary>Bytes counting up, in two halves with a wait between them.</summary>
public sealed class HeldStream(long length, Task release) : Stream
{
    private long position;

    public bool Disposed { get; private set; }

    public override bool CanRead => true;

    public override bool CanSeek => false;

    public override bool CanWrite => false;

    public override long Length => throw new NotSupportedException();

    public override long Position { get => position; set => throw new NotSupportedException(); }

    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
    {
        if (position == length / 2)
        {
            await release.WaitAsync(TimeSpan.FromSeconds(30), cancellationToken);
        }

        var end = position < length / 2 ? length / 2 : length;
        var count = (int)Math.Min(buffer.Length, end - position);
        buffer.Span[..count].Fill(7);
        position += count;
        return count;
    }

    public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();

    public override void Flush() { }

    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

    public override void SetLength(long value) => throw new NotSupportedException();

    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

    protected override void Dispose(bool disposing)
    {
        Disposed = true;
        base.Dispose(disposing);
    }
}

public sealed class DocumentsService(Gate gate) : IDocumentsService
{
    private static async Task<(long Size, long Sum)> Read(Stream content, Action first, CancellationToken cancellationToken)
    {
        var buffer = new byte[65536];
        long size = 0, sum = 0;
        int read;
        while ((read = await content.ReadAsync(buffer, cancellationToken)) > 0)
        {
            if (size == 0)
            {
                first();
            }

            size += read;
            foreach (var value in buffer.AsSpan(0, read))
            {
                sum += value;
            }
        }

        return (size, sum);
    }

    public async Task<DocumentsUploadResult> UploadAsync(string name, FileContent file, CancellationToken cancellationToken)
    {
        var (size, sum) = await Read(file.Content, () => gate.Opened.TrySetResult(), cancellationToken);
        return new DocumentsUploadResult.Ok(
            new DocumentsUploadResponse { Size = size, ContentType = file.ContentType, Checksum = sum });
    }

    public Task<DocumentsDownloadResult> DownloadAsync(string name, CancellationToken cancellationToken) =>
        Task.FromResult<DocumentsDownloadResult>(name switch
        {
            "missing" => new DocumentsDownloadResult.NotFound(new Missing { Message = "gone" }),
            "held" => new DocumentsDownloadResult.Ok(new FileContent(new HeldStream(8_000_000, gate.Opened.Task))),
            _ => new DocumentsDownloadResult.Ok(
                new FileContent(new MemoryStream(Encoding.UTF8.GetBytes("hello")))
                {
                    ContentType = "text/x-greeting",
                    FileName = name,
                }),
        });

    public async Task<DocumentsLargeResult> LargeAsync(FileContent file, CancellationToken cancellationToken) =>
        new DocumentsLargeResult.Ok((await Read(file.Content, () => { }, cancellationToken)).Size);

    public async Task<DocumentsSmallResult> SmallAsync(FileContent file, CancellationToken cancellationToken) =>
        new DocumentsSmallResult.Ok((await Read(file.Content, () => { }, cancellationToken)).Size);

    public async Task<DocumentsOptionalResult> OptionalAsync(FileContent? file, CancellationToken cancellationToken) =>
        new DocumentsOptionalResult.Ok(file is null
            ? "none"
            : $"{(await Read(file.Content, () => { }, cancellationToken)).Size}");

    public Task<DocumentsGeneratedResult> GeneratedAsync(long size, CancellationToken cancellationToken)
    {
        var content = new MemoryStream(new byte[size]);
        if (size == 99)
        {
            gate.Sent = content;
        }

        return Task.FromResult<DocumentsGeneratedResult>(new DocumentsGeneratedResult.Created(
            new FileContent(content), size == 99 ? "a\nb" : "tag"));
    }
}

public sealed class TypedService(Gate gate) : ITypedService
{
    public Task<TypedImageResult> ImageAsync(FileContent image, CancellationToken cancellationToken) =>
        Echo(
            image,
            copy =>
            {
                // One byte asks for an answer of a type the spec does not name.
                if (copy.Content.Length != 1)
                {
                    return (TypedImageResult)new TypedImageResult.Ok(copy);
                }

                gate.Sent = copy.Content;
                return new TypedImageResult.Ok(copy with { ContentType = "text/html" });
            },
            cancellationToken);

    public Task<TypedTableResult> TableAsync(FileContent table, CancellationToken cancellationToken) =>
        Echo(table, copy => (TypedTableResult)new TypedTableResult.Ok(copy), cancellationToken);

    public Task<TypedRawResult> RawAsync(string contentType, byte[] data, CancellationToken cancellationToken) =>
        Task.FromResult<TypedRawResult>(new TypedRawResult.Ok(data));

    public Task<TypedInlineResult> InlineAsync(TypedInlineRequest body, CancellationToken cancellationToken) =>
        throw new NotImplementedException();

    private static async Task<T> Echo<T>(FileContent sent, Func<FileContent, T> answer, CancellationToken cancellationToken)
    {
        var copy = new MemoryStream();
        await sent.Content.CopyToAsync(copy, cancellationToken);
        copy.Position = 0;
        return answer(new FileContent(copy));
    }
}

public sealed class Server : IAsyncLifetime
{
    private WebApplication? app;

    public HttpClient Client { get; private set; } = new();

    public Gate Gate { get; } = new();

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { EnvironmentName = "Development" });
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddFilesApi();
        builder.Services.AddSingleton(Gate);
        builder.Services.AddScoped<IDocumentsService, DocumentsService>();
        builder.Services.AddScoped<ITypedService, TypedService>();
        app = builder.Build();
        app.UseFilesApi();
        app.MapFilesApi();
        await app.StartAsync();
        Client = new HttpClient
        {
            BaseAddress = new Uri(app.Services.GetRequiredService<IServer>()
                .Features.Get<IServerAddressesFeature>()!.Addresses.First()),
        };
    }

    public async Task DisposeAsync()
    {
        Client.Dispose();
        if (app is not null)
        {
            await app.DisposeAsync();
        }
    }
}

public class FileTests(Server server) : IClassFixture<Server>
{
    private static HttpContent Content(Stream stream, string? type)
    {
        var content = new StreamContent(stream);
        if (type is not null)
        {
            content.Headers.ContentType = MediaTypeHeaderValue.Parse(type);
        }

        return content;
    }

    private static HttpContent Bytes(int length, string? type = "application/octet-stream") =>
        Content(new MemoryStream(Enumerable.Repeat((byte)1, length).ToArray()), type);

    [Fact]
    public async Task AnUploadReachesTheServiceBeforeItEnds()
    {
        server.Gate.Reset();
        // The second half is sent only once the service has read from the first.
        var sent = new HeldStream(8_000_000, server.Gate.Opened.Task);

        using var response = await server.Client.PostAsync("/documents?name=a", Content(sent, "video/mp4"));

        Assert.Equal(
            """{"size":8000000,"contentType":"video/mp4","checksum":56000000}""",
            await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task ADownloadReachesTheClientBeforeItEnds()
    {
        server.Gate.Reset();
        using var response = await server.Client.GetAsync(
            "/documents/held", HttpCompletionOption.ResponseHeadersRead);
        await using var body = await response.Content.ReadAsStreamAsync();
        var buffer = new byte[65536];

        // The server holds back the second half until the client has read from the first.
        long size = await body.ReadAsync(buffer).AsTask().WaitAsync(TimeSpan.FromSeconds(30));
        server.Gate.Opened.TrySetResult();
        int read;
        while ((read = await body.ReadAsync(buffer)) > 0)
        {
            size += read;
        }

        Assert.Equal(8_000_000, size);
        Assert.Equal("application/octet-stream", response.Content.Headers.ContentType?.ToString());
        Assert.Null(response.Content.Headers.ContentDisposition);
    }

    [Theory]
    [InlineData("report.pdf")]
    [InlineData("a \"quoted\" name.txt")]
    [InlineData("résumé.txt")]
    public async Task ADownloadNamesItsFileAndType(string name)
    {
        using var response = await server.Client.GetAsync($"/documents/{Uri.EscapeDataString(name)}");

        Assert.Equal("hello", await response.Content.ReadAsStringAsync());
        Assert.Equal("text/x-greeting", response.Content.Headers.ContentType?.ToString());
        Assert.Equal(5, response.Content.Headers.ContentLength);
        var disposition = response.Content.Headers.ContentDisposition!;
        Assert.Equal("attachment", disposition.DispositionType);
        // A name outside ASCII is carried whole beside a plain one.
        Assert.Equal(name, disposition.FileNameStar ?? disposition.FileName!.Trim('"').Replace("\\\"", "\""));
    }

    [Fact]
    public async Task ADownloadMayAnswerOtherwise()
    {
        using var response = await server.Client.GetAsync("/documents/missing");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("""{"message":"gone"}""", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    // The header declared beside the file cannot be written.
    [InlineData("/documents/generated/1?")]
    // The type is not one the spec names.
    [InlineData("/typed/image")]
    public async Task AFileIsDisposedWhenItCannotBeSent(string path)
    {
        server.Gate.Sent = null;
        using var response = path.StartsWith("/typed", StringComparison.Ordinal)
            ? await server.Client.PutAsync(path, Bytes(1, "image/png"))
            : await server.Client.GetAsync("/documents/generated/99");

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        var sent = server.Gate.Sent!;
        for (var wait = 0; wait < 100 && sent.CanRead; wait++)
        {
            await Task.Delay(50);
        }

        Assert.False(sent.CanRead);
    }

    [Fact]
    public async Task AFileKeepsItsStatusAndHeaders()
    {
        using var response = await server.Client.GetAsync("/documents/generated/3");

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal("tag", response.Headers.GetValues("etag").Single());
        Assert.Equal(3, (await response.Content.ReadAsByteArrayAsync()).Length);
    }

    [Theory]
    // The server's own limit.
    [InlineData("/documents?name=a", 31_000_000, HttpStatusCode.RequestEntityTooLarge)]
    // A limit of the spec, above and below it.
    [InlineData("/documents/large", 31_000_000, HttpStatusCode.OK)]
    [InlineData("/documents/small", 10, HttpStatusCode.OK)]
    [InlineData("/documents/small", 11, HttpStatusCode.RequestEntityTooLarge)]
    public async Task ABodyOverTheLimitIsRefused(string path, int length, HttpStatusCode expected)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = Bytes(length) };
        // Waits for the answer before sending, so that a refusal is read and not a closed connection.
        request.Headers.ExpectContinue = true;

        using var response = await server.Client.SendAsync(request);

        Assert.Equal(expected, response.StatusCode);
    }

    [Fact]
    public async Task AFileThatMayBeLeftOutIsNothingWhenItIs()
    {
        using var none = await server.Client.PostAsync("/documents/optional", null);
        using var empty = await server.Client.PostAsync("/documents/optional", Bytes(0));
        using var some = await server.Client.PostAsync("/documents/optional", Bytes(3));

        // Sent in chunks, with no type and no length.
        using var chunks = new HttpRequestMessage(HttpMethod.Post, "/documents/optional")
        {
            Content = Bytes(3, null),
        };
        chunks.Headers.TransferEncodingChunked = true;
        using var chunked = await server.Client.SendAsync(chunks);

        Assert.Equal("3", await chunked.Content.ReadAsStringAsync());
        Assert.Equal("none", await none.Content.ReadAsStringAsync());
        Assert.Equal("0", await empty.Content.ReadAsStringAsync());
        Assert.Equal("3", await some.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("/typed/image", "image/png")]
    [InlineData("/typed/table", "text/csv")]
    public async Task AFileOfOneTypeTakesAndGivesThatType(string path, string type)
    {
        using var response = await server.Client.PutAsync(path, Bytes(4, type));
        using var wrong = await server.Client.PutAsync(path, Bytes(4, "application/pdf"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(type, response.Content.Headers.ContentType?.MediaType);
        Assert.Equal(4, (await response.Content.ReadAsByteArrayAsync()).Length);
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, wrong.StatusCode);
        Assert.Equal("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
        using var unnamed = await server.Client.PutAsync(path, Bytes(4, null));
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, unnamed.StatusCode);
    }

    [Fact]
    public async Task ADocumentSaysAFileIsBinary()
    {
        var document = JsonNode.Parse(await server.Client.GetStringAsync("/openapi/v1.json"))!;
        var download = document["paths"]!["/documents/{name}"]!["get"]!["responses"]!["200"]!["content"]!;
        var upload = document["paths"]!["/documents"]!["post"]!["requestBody"]!["content"]!;
        var image = document["paths"]!["/typed/image"]!["put"]!["requestBody"]!["content"]!;

        var raw = document["paths"]!["/typed/raw"]!["put"]!;

        foreach (var content in new[]
        {
            download["application/octet-stream"],
            upload["*/*"],
            image["image/png"],
            raw["requestBody"]!["content"]!["application/octet-stream"],
            raw["responses"]!["200"]!["content"]!["application/octet-stream"],
        })
        {
            var schema = content!["schema"]!;
            if (schema["$ref"] is { } reference)
            {
                schema = document["components"]!["schemas"]![reference.ToString().Split('/')[^1]]!;
            }

            Assert.Equal("binary", schema["format"]?.ToString());
        }
    }
}
