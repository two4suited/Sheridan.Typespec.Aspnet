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

/// <summary>What the service of the sample sees of the client leaving.</summary>
public sealed class Seen
{
    public TaskCompletionSource Started { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public TaskCompletionSource Cancelled { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
}

public sealed class Lines(Seen seen) : ILinesService
{
    public async Task<LinesSendResult> SendAsync(
        string contentType, IAsyncEnumerable<Info> stream, CancellationToken cancellationToken)
    {
        var count = 0;
        await foreach (var line in stream.WithCancellation(cancellationToken))
        {
            Assert.NotNull(line.Desc);
            count++;
        }

        return new LinesSendResult.Ok(new Count { Lines = count });
    }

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
        var builder = WebApplication.CreateBuilder();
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

    [Fact]
    public async Task RefusesALineThatIsNotTheType()
    {
        var body = new StringContent("{\"desc\":\"a\"}\n{\"desc\":5}", Encoding.UTF8, "application/jsonl");

        var response = await client.PostAsync("/lines/send", body);

        Assert.NotEqual(HttpStatusCode.OK, response.StatusCode);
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
