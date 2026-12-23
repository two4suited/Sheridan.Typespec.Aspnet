using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Runtime.CompilerServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Live.Tests;

/// <summary>What the service of the sample sees of its callers, and of a client leaving.</summary>
public sealed class Seen
{
    /// <summary>True once a request to send lines has reached the service.</summary>
    public bool Sent { get; set; }

    public TaskCompletionSource Started { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public TaskCompletionSource Cancelled { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
}

public sealed class Lines(Seen seen) : ILinesService
{
    public async Task<LinesSendResult> SendAsync(
        string contentType, IAsyncEnumerable<Info> stream, CancellationToken cancellationToken)
    {
        seen.Sent = true;
        var count = 0;
        await foreach (var line in stream.WithCancellation(cancellationToken))
        {
            Assert.NotNull(line.Desc);
            count++;
        }

        return new LinesSendResult.Ok(new Count { Lines = count });
    }

    public async Task<LinesCodesResult> CodesAsync(
        string contentType, IAsyncEnumerable<Code> stream, CancellationToken cancellationToken)
    {
        var count = 0;
        await foreach (var _ in stream.WithCancellation(cancellationToken))
        {
            count++;
        }

        return new LinesCodesResult.Ok(new Count { Lines = count });
    }

    public Task<LinesEchoResult> EchoAsync(
        string contentType, IAsyncEnumerable<Info> stream, CancellationToken cancellationToken) =>
        Task.FromResult<LinesEchoResult>(new LinesEchoResult.Ok(stream));

    public Task<LinesMaybeResult> MaybeAsync(
        string contentType, System.Collections.Generic.IAsyncEnumerable<Info?> stream, CancellationToken cancellationToken) =>
        Task.FromResult<LinesMaybeResult>(new LinesMaybeResult.Ok(stream));

    public Task<LinesNumbersResult> NumbersAsync(
        string contentType, IAsyncEnumerable<byte[]> stream, CancellationToken cancellationToken) =>
        Task.FromResult<LinesNumbersResult>(new LinesNumbersResult.Ok(stream));

    public Task<LinesWaitsResult> WaitsAsync(
        string contentType, IAsyncEnumerable<TimeSpan[]> stream, CancellationToken cancellationToken) =>
        Task.FromResult<LinesWaitsResult>(new LinesWaitsResult.Ok(stream));

    public Task<LinesDigitsResult> DigitsAsync(
        string contentType, IAsyncEnumerable<byte[]> stream, CancellationToken cancellationToken) =>
        Task.FromResult<LinesDigitsResult>(new LinesDigitsResult.Ok(stream));

    public Task<LinesReceiveResult> ReceiveAsync(CancellationToken cancellationToken) =>
        Task.FromResult<LinesReceiveResult>(new LinesReceiveResult.Ok(Gives(["one", "two", "three"])));

    public Task<LinesEndlessResult> EndlessAsync(CancellationToken cancellationToken) =>
        Task.FromResult<LinesEndlessResult>(new LinesEndlessResult.Ok(Forever(seen)));

    private static async IAsyncEnumerable<Info> Gives(string[] values)
    {
        foreach (var value in values)
        {
            yield return new Info { Desc = value };
            await Task.Yield();
        }
    }

    public static async IAsyncEnumerable<Info> Forever(
        Seen seen, [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        seen.Started.TrySetResult();
        try
        {
            for (var index = 0; ; index++)
            {
                yield return new Info { Desc = $"line {index}" };
                await Task.Delay(20, cancellationToken);
            }
        }
        finally
        {
            // The service's enumeration was ended, which is what a client leaving must do.
            seen.Cancelled.TrySetResult();
        }
    }
}

public sealed class Feeds(Seen seen) : IFeedsService
{
    public Task<FeedsUnnamedResult> UnnamedAsync(CancellationToken cancellationToken) =>
        Task.FromResult<FeedsUnnamedResult>(new FeedsUnnamedResult.Ok(Unnamed()));

    private static async IAsyncEnumerable<FeedsUnnamedEvent> Unnamed()
    {
        foreach (var desc in new[] { "one", "two", "three" })
        {
            yield return new FeedsUnnamedEvent.Message(new Info { Desc = desc });
            await Task.Yield();
        }
    }

    public Task<FeedsNamedResult> NamedAsync(CancellationToken cancellationToken) =>
        Task.FromResult<FeedsNamedResult>(new FeedsNamedResult.Ok(Named()));

    private static async IAsyncEnumerable<FeedsNamedEvent> Named()
    {
        yield return new FeedsNamedEvent.Created(new Info { Desc = "resp_1" });
        yield return new FeedsNamedEvent.Delta(new Info { Desc = "Hello\nworld" });
        yield return new FeedsNamedEvent.Done();
        // Nothing after the terminal event is sent.
        yield return new FeedsNamedEvent.Delta(new Info { Desc = "never" });
        await Task.Yield();
    }

    public Task<FeedsResumeResult> ResumeAsync(string? lastEventId, CancellationToken cancellationToken) =>
        Task.FromResult<FeedsResumeResult>(new FeedsResumeResult.Ok(Resume(lastEventId)));

    private static async IAsyncEnumerable<FeedsResumeEvent> Resume(string? lastEventId)
    {
        var from = lastEventId is null ? 1 : int.Parse(lastEventId["event-".Length..]) + 1;
        for (var number = from; number < from + 2; number++)
        {
            yield return new FeedsResumeEvent.Message(new Info { Desc = $"n{number}" })
            {
                Id = $"event-{number}",
                Retry = number == from ? TimeSpan.FromSeconds(1.5) : null,
            };
            await Task.Yield();
        }

        // An id with a line break cannot be sent.
        yield return new FeedsResumeEvent.Message(new Info { Desc = "bad" }) { Id = "a\nb" };
    }

    public Task<FeedsReadingsResult> ReadingsAsync(CancellationToken cancellationToken) =>
        Task.FromResult<FeedsReadingsResult>(new FeedsReadingsResult.Ok(Readings()));

    private static async IAsyncEnumerable<FeedsReadingsEvent> Readings()
    {
        await Task.Yield();
        yield return new FeedsReadingsEvent.Small([1, 255]);
        yield return new FeedsReadingsEvent.ByName(new() { ["a"] = [2] });
    }

    public Task<FeedsEncodedResult> EncodedAsync(CancellationToken cancellationToken) =>
        Task.FromResult<FeedsEncodedResult>(new FeedsEncodedResult.Ok(Encoded()));

    private static async IAsyncEnumerable<FeedsEncodedEvent> Encoded()
    {
        await Task.Yield();
        yield return new FeedsEncodedEvent.Waits([TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(90)]);
        yield return new FeedsEncodedEvent.Digits([1, 255]);
        yield return new FeedsEncodedEvent.One(TimeSpan.FromSeconds(2));
        yield return new FeedsEncodedEvent.Text(TimeSpan.FromSeconds(3));
        yield return new FeedsEncodedEvent.Lasting(TimeSpan.FromSeconds(4));
    }

    public Task<FeedsEndlessResult> EndlessAsync(CancellationToken cancellationToken) =>
        Task.FromResult<FeedsEndlessResult>(new FeedsEndlessResult.Ok(Forever(seen)));

    private static async IAsyncEnumerable<FeedsEndlessEvent> Forever(
        Seen seen, [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        seen.Started.TrySetResult();
        try
        {
            while (true)
            {
                yield return new FeedsEndlessEvent.Delta(new Info { Desc = "tick" });
                await Task.Delay(20, cancellationToken);
            }
        }
        finally
        {
            seen.Cancelled.TrySetResult();
        }
    }
}

/// <summary>Streams of lines and of events. Both styles are tested with these.</summary>
public class StreamTests : IAsyncLifetime
{
    private WebApplication app = null!;
    private HttpClient client = null!;
    private readonly Seen seen = new();

    public async Task InitializeAsync()
    {
        // The document is served in development.
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Development" });
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddLiveApi();
        builder.Services.AddSingleton(seen);
        builder.Services.AddScoped<ILinesService, Lines>();
        builder.Services.AddScoped<IFeedsService, Feeds>();
        app = builder.Build();
        app.UseLiveApi();
        app.MapLiveApi();
        await app.StartAsync();
        client = new HttpClient
        {
            BaseAddress = new Uri(app.Services.GetRequiredService<IServer>()
                .Features.Get<IServerAddressesFeature>()!.Addresses.First()),
            Timeout = TimeSpan.FromSeconds(30),
        };
    }

    public async Task DisposeAsync()
    {
        client.Dispose();
        await app.DisposeAsync();
    }

    [Fact]
    public async Task WritesTheValuesOfAServiceAsLines()
    {
        var response = await client.GetAsync("/lines/receive");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/jsonl", response.Content.Headers.ContentType!.MediaType);
        Assert.Equal(
            ["""{"desc":"one"}""", """{"desc":"two"}""", """{"desc":"three"}"""],
            (await response.Content.ReadAsStringAsync()).Split('\n', StringSplitOptions.RemoveEmptyEntries));
    }

    [Fact]
    public async Task ReadsTheLinesOfARequestAsTheServiceAsksForThem()
    {
        var body = new StringContent("{\"desc\":\"a\"}\n\n{\"desc\":\"b\"}\n{\"desc\":\"c\"}",
            Encoding.UTF8, "application/jsonl");

        var response = await client.PostAsync("/lines/send", body);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("\"lines\":3", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("{\"desc\":5}")]
    [InlineData("null")]
    [InlineData("  ")]
    public async Task RefusesALineThatIsNotTheType(string line)
    {
        var response = await client.PostAsync("/lines/send", Lined("{\"desc\":\"a\"}\n" + line));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Theory]
    [InlineData("application/json", HttpStatusCode.UnsupportedMediaType)]
    [InlineData("text/plain", HttpStatusCode.UnsupportedMediaType)]
    // Without one, the header that the operation requires is missing.
    [InlineData(null, HttpStatusCode.BadRequest)]
    public async Task RefusesLinesOfAnotherContentType(string? type, HttpStatusCode expected)
    {
        var body = Lined("{\"desc\":\"a\"}");
        body.Headers.ContentType = type is null ? null : new MediaTypeHeaderValue(type);

        var response = await client.PostAsync("/lines/send", body);

        Assert.Equal(expected, response.StatusCode);
        Assert.False(seen.Sent);
    }

    [Fact]
    public async Task ReadsAndWritesALineOfNullWhereTheTypeTakesIt()
    {
        const string lines = "{\"desc\":\"a\"}\nnull\n";
        using var response = await client.PostAsync("/lines/maybe", Lined(lines));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(lines, await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task ReadsAndWritesAListOfSmallNumbersAsNumbers()
    {
        using var content = new StringContent("[1,255]\n[]\n", Encoding.UTF8, "application/jsonl");
        using var response = await client.PostAsync("/lines/numbers", content);

        Assert.Equal("[1,255]\n[]\n", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("waits", "[5,90]\n[]\n")]
    [InlineData("digits", "[\"1\",\"255\"]\n")]
    public async Task ReadsAndWritesTheItemsOfALineAsEncoded(string path, string lines)
    {
        using var response = await client.PostAsync($"/lines/{path}", Lined(lines));

        Assert.Equal(lines, await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task SendsAndDescribesTheDataOfEventsAsEncoded()
    {
        Assert.Equal(
            "event: waits\ndata: [5,90]\n\nevent: digits\ndata: [\"1\",\"255\"]\n\n"
            + "event: one\ndata: 2000\n\nevent: text\ndata: 3\n\n"
            + "event: lasting\ndata: PT4S\n\n",
            await client.GetStringAsync("/events/encoded"));

        var text = await client.GetStringAsync("/openapi/v1.json");
        var document = System.Text.Json.Nodes.JsonNode.Parse(text)!;
        var variants = document["paths"]!["/events/encoded"]!["get"]!["responses"]!["200"]!
            ["content"]!["text/event-stream"]!["itemSchema"]!["oneOf"]!.AsArray();
        foreach (var (at, type, format) in new[] { (0, "integer", "int32"), (1, "string", "uint8") })
        {
            var items = variants[at]!["properties"]!["data"]!["contentSchema"]!["items"]!;
            Assert.Equal(type, (string?)items["type"]);
            Assert.Equal(format, (string?)items["format"]);
        }

        // Text is described as it is written, which is not how the value's own type is.
        var seconds = variants[3]!["properties"]!["data"]!["contentSchema"]!;
        Assert.Equal("integer", (string?)seconds["type"]);
        Assert.Equal("int32", (string?)seconds["format"]);

        // Data that may be null says so.
        foreach (var at in new[] { 5, 6 })
        {
            var choices = variants[at]!["properties"]!["data"]!["contentSchema"]!["oneOf"]!.AsArray();
            Assert.Contains(choices, choice => (string?)choice!["type"] == "null");
        }

        var due = variants[7]!["properties"]!["data"]!["contentSchema"]!;
        Assert.Equal("http-date", (string?)due["format"]);
    }

    // The constraints of a line are for the service to check (ADR 0179).
    [Fact]
    public async Task DoesNotCheckTheConstraintsOfALine()
    {
        var response = await client.PostAsync("/lines/codes", Lined("{\"code\":\"a\"}\n{\"code\":\"abc\"}"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("\"lines\":2", await response.Content.ReadAsStringAsync());
    }

    // The response has begun by the time the bad line is read, so it is too late for a 400.
    [Fact]
    public async Task CutsAnEchoShortAtALineThatIsNotTheType()
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/lines/echo")
        {
            Content = Lined("{\"desc\":\"a\"}\n{\"desc\":5}\n{\"desc\":\"c\"}"),
        };
        using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
        await using var stream = await response.Content.ReadAsStreamAsync();
        using var reader = new StreamReader(stream);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("{\"desc\":\"a\"}", await reader.ReadLineAsync());
        // Not the end of the stream, which would look to the client as if all had been sent.
        await Assert.ThrowsAnyAsync<IOException>(() => reader.ReadToEndAsync());
    }

    // A browser asks before it sends this content type from another site, but the endpoint does not
    // count on that: a request with a cookie is judged.
    [Theory]
    [InlineData("https://other.example.com", "cross-site", true, HttpStatusCode.Forbidden)]
    [InlineData("https://other.example.com", null, true, HttpStatusCode.Forbidden)]
    [InlineData("https://other.example.com", "cross-site", false, HttpStatusCode.OK)]
    [InlineData(null, "same-origin", true, HttpStatusCode.OK)]
    [InlineData(null, null, true, HttpStatusCode.OK)]
    public async Task RefusesLinesThatAnotherSiteSendsWithACookie(
        string? origin, string? site, bool cookie, HttpStatusCode expected)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/lines/send")
        {
            Content = Lined("{\"desc\":\"a\"}"),
        };
        if (origin is not null)
        {
            request.Headers.Add("Origin", origin);
        }

        if (site is not null)
        {
            request.Headers.Add("Sec-Fetch-Site", site);
        }

        if (cookie)
        {
            request.Headers.Add("Cookie", "host-session=1");
        }

        var response = await client.SendAsync(request);

        Assert.Equal(expected, response.StatusCode);
        Assert.Equal(expected == HttpStatusCode.OK, seen.Sent);
    }

    private static StringContent Lined(string lines) => new(lines, Encoding.UTF8, "application/jsonl");

    [Fact]
    public async Task WritesTheIdAndRetryOfAnEventAndTakesLastEventIdFromTheClient()
    {
        using var first = new HttpRequestMessage(HttpMethod.Get, "/events/resume");
        using var again = new HttpRequestMessage(HttpMethod.Get, "/events/resume");
        again.Headers.Add("Last-Event-ID", "event-2");

        // The event with a bad id is not sent, and the response is cut short.
        var one = await ReadUntilEnd(first);
        var two = await ReadUntilEnd(again);

        Assert.StartsWith(
            "id: event-1\nretry: 1500\ndata: {\"desc\":\"n1\"}\n\nid: event-2\ndata: {\"desc\":\"n2\"}\n\n", one);
        Assert.StartsWith("id: event-3\nretry: 1500\ndata: {\"desc\":\"n3\"}\n\nid: event-4\n", two);
        Assert.DoesNotContain("bad", one);
    }

    private async Task<string> ReadUntilEnd(HttpRequestMessage request)
    {
        using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
        await using var stream = await response.Content.ReadAsStreamAsync();
        var text = new StringBuilder();
        var buffer = new byte[256];
        try
        {
            int read;
            while ((read = await stream.ReadAsync(buffer)) > 0)
            {
                text.Append(Encoding.UTF8.GetString(buffer, 0, read));
            }
        }
        catch (IOException)
        {
            // The response was cut short, as it is when an event cannot be written.
        }

        return text.ToString();
    }

    [Fact]
    public async Task DescribesTheMessagesOfEventsInTheDocument()
    {
        var text = await client.GetStringAsync("/openapi/v1.json");
        var document = System.Text.Json.Nodes.JsonNode.Parse(text)!;
        var media = document["paths"]!["/events/named"]!["get"]!["responses"]!["200"]!["content"]!["text/event-stream"]!;

        var item = media["itemSchema"];
        Assert.NotNull(item);
        var variants = item["oneOf"]!.AsArray();
        Assert.Equal(3, variants.Count);
        Assert.Equal("created", (string?)variants[0]!["properties"]!["event"]!["const"]);
        Assert.Equal("application/json", (string?)variants[0]!["properties"]!["data"]!["contentMediaType"]);
        Assert.NotNull(variants[0]!["properties"]!["data"]!["contentSchema"]);
        Assert.Equal("[DONE]", (string?)variants[2]!["properties"]!["data"]!["const"]);
    }

    [Fact]
    public async Task SendsAndDescribesSmallNumbersInEventsAsNumbers()
    {
        Assert.Equal(
            "event: small\ndata: [1,255]\n\nevent: byName\ndata: {\"a\":[2]}\n\n",
            await client.GetStringAsync("/events/readings"));

        var text = await client.GetStringAsync("/openapi/v1.json");
        var document = System.Text.Json.Nodes.JsonNode.Parse(text)!;
        var variants = document["paths"]!["/events/readings"]!["get"]!["responses"]!["200"]!
            ["content"]!["text/event-stream"]!["itemSchema"]!["oneOf"]!.AsArray();
        var list = """{"type":"array","items":{"type":"integer","format":"uint8"}}""";
        foreach (var (at, expected) in new[]
        {
            (0, list),
            (1, $$"""{"type":"object","additionalProperties":{{list}}}"""),
        })
        {
            var data = variants[at]!["properties"]!["data"]!["contentSchema"]!.AsObject();
            // What the type holding the data says of itself.
            data.Remove("description");
            Assert.True(
                System.Text.Json.Nodes.JsonNode.DeepEquals(System.Text.Json.Nodes.JsonNode.Parse(expected), data),
                data.ToJsonString());
        }
    }

    [Fact]
    public async Task WritesUnnamedEventsWithNoEventField()
    {
        var response = await client.GetAsync("/events/unnamed");

        Assert.Equal("text/event-stream", response.Content.Headers.ContentType!.MediaType);
        Assert.Equal(
            "data: {\"desc\":\"one\"}\n\ndata: {\"desc\":\"two\"}\n\ndata: {\"desc\":\"three\"}\n\n",
            await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task WritesNamedEventsAndStopsAtTheTerminalOne()
    {
        var response = await client.GetAsync("/events/named");

        Assert.Equal(
            "event: created\ndata: {\"desc\":\"resp_1\"}\n\n"
            + "event: delta\ndata: {\"desc\":\"Hello\\nworld\"}\n\n"
            + "data: [DONE]\n\n",
            await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("/lines/endless")]
    [InlineData("/events/endless")]
    public async Task EndsTheServicesEnumerationWhenTheClientDisconnects(string path)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
        await using (var stream = await response.Content.ReadAsStreamAsync())
        {
            var buffer = new byte[8];
            // The first of the values arrives while the rest are still being given.
            Assert.True(await stream.ReadAsync(buffer) > 0);
            await seen.Started.Task.WaitAsync(TimeSpan.FromSeconds(5));
        }

        response.Dispose();

        // The client has gone, so the service is told, and its enumeration ends.
        await seen.Cancelled.Task.WaitAsync(TimeSpan.FromSeconds(10));
    }
}
