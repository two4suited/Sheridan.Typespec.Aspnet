using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Paging;
using Xunit;

namespace Paging.Tests;

/// <summary>Five items, numbered from 1.</summary>
internal static class Items
{
    public const int Count = 5;

    public static Item[] From(int skip, int take) =>
        Enumerable.Range(1, Count).Skip(skip).Take(take).Select(id => new Item { Id = id }).ToArray();
}

public sealed class ClientService : IClientService
{
    public Task<ClientOffsetResult> OffsetAsync(int skip, int pageSize, CancellationToken cancellationToken) =>
        Task.FromResult<ClientOffsetResult>(new ClientOffsetResult.Ok(
            new Page { Items = Items.From(skip, pageSize), Total = Items.Count }));

    public Task<ClientNumberedResult> NumberedAsync(int page, int size, CancellationToken cancellationToken) =>
        Task.FromResult<ClientNumberedResult>(new ClientNumberedResult.Ok(
            new Page { Items = Items.From((page - 1) * size, size), Total = Items.Count }));

    public Task<ClientTokenResult> TokenAsync(string? token, CancellationToken cancellationToken)
    {
        var skip = token is null ? 0 : int.Parse(token, CultureInfo.InvariantCulture);
        var next = skip + 2 < Items.Count ? (skip + 2).ToString(CultureInfo.InvariantCulture) : null;
        return Task.FromResult<ClientTokenResult>(new ClientTokenResult.Ok(
            new TokenPage { Items = Items.From(skip, 2), Next = next }));
    }

    public Task<ClientHeaderResult> HeaderAsync(string? token, CancellationToken cancellationToken)
    {
        var skip = token is null ? 0 : int.Parse(token, CultureInfo.InvariantCulture);
        var next = skip + 2 < Items.Count ? (skip + 2).ToString(CultureInfo.InvariantCulture) : null;
        return Task.FromResult<ClientHeaderResult>(new ClientHeaderResult.Ok(
            new ClientHeaderResponse { Items = Items.From(skip, 2) }, next));
    }
}

public sealed class ServerService(IRequestContext request) : IServerService
{
    private static string Number(int value) => value.ToString(CultureInfo.InvariantCulture);

    private LinkPage Page(string name, int skip) => new()
    {
        Items = Items.From(skip, 2),
        Next = skip + 2 < Items.Count ? request.With((name, Number(skip + 2))) : null,
        Previous = skip > 0 ? request.With((name, Number(Math.Max(0, skip - 2)))) : null,
        First = request.With((name, null)),
        Last = request.With((name, Number(4))),
    };

    public Task<ServerDeclaredResult> DeclaredAsync(
        string kind, string? filter, int skip, CancellationToken cancellationToken) =>
        Task.FromResult<ServerDeclaredResult>(new ServerDeclaredResult.Ok(Page("skip", skip)));

    public Task<ServerOpaqueResult> OpaqueAsync(CancellationToken cancellationToken)
    {
        var cursor = request.QueryValue("cursor");
        var skip = cursor is null ? 0 : int.Parse(cursor, CultureInfo.InvariantCulture);
        return Task.FromResult<ServerOpaqueResult>(new ServerOpaqueResult.Ok(Page("cursor", skip)));
    }
}

public sealed class Server : IAsyncLifetime
{
    private WebApplication? app;

    public HttpClient Client { get; private set; } = new();

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddPagingApi();
        builder.Services.AddScoped<IClientService, ClientService>();
        builder.Services.AddScoped<IServerService, ServerService>();
        app = builder.Build();
        app.UsePathBase("/base path");
        app.UsePagingApi();
        app.MapPagingApi();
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

public class PagingTests(Server server) : IClassFixture<Server>
{
    private async Task<(JsonNode Page, HttpResponseMessage Response)> Get(string path, string? token = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (token is not null)
        {
            request.Headers.Add("x-token", token);
        }

        var response = await server.Client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, $"{path}: {response.StatusCode} {text}");
        return (JsonNode.Parse(text)!, response);
    }

    private static int[] Ids(JsonNode page) =>
        page["items"]!.AsArray().Select(item => item!["id"]!.GetValue<int>()).ToArray();

    [Theory]
    [InlineData("/client/offset", new[] { 1, 2 })]
    [InlineData("/client/offset?skip=4", new[] { 5 })]
    [InlineData("/client/offset?skip=1&page-size=3", new[] { 2, 3, 4 })]
    [InlineData("/client/numbered", new[] { 1, 2 })]
    [InlineData("/client/numbered?page=2&size=3", new[] { 4, 5 })]
    public async Task AClientAsksForAPageByOffsetOrNumber(string path, int[] expected)
    {
        Assert.Equal(expected, Ids((await Get(path)).Page));
    }

    [Fact]
    public async Task AClientFollowsATokenInTheBody()
    {
        var seen = new List<int>();
        string? token = null;
        do
        {
            var (page, _) = await Get("/client/token" + (token is null ? "" : $"?token={token}"));
            seen.AddRange(Ids(page));
            token = page["next"]?.GetValue<string>();
        }
        while (token is not null);

        Assert.Equal(new[] { 1, 2, 3, 4, 5 }, seen);
    }

    [Fact]
    public async Task AClientFollowsATokenInAHeader()
    {
        var seen = new List<int>();
        string? token = null;
        do
        {
            var (page, response) = await Get("/client/header", token);
            seen.AddRange(Ids(page));
            token = response.Headers.TryGetValues("x-next-token", out var values) ? values.Single() : null;
        }
        while (token is not null);

        Assert.Equal(new[] { 1, 2, 3, 4, 5 }, seen);
    }

    [Theory]
    [InlineData("/base%20path/server/declared/a%20b%3F?filter=x%26y+z")]
    [InlineData("/base%20path/server/opaque?other=%C3%A9")]
    public async Task AClientFollowsTheLinksOfTheServer(string start)
    {
        var seen = new List<int>();
        var path = start;
        JsonNode page;
        do
        {
            page = (await Get(path)).Page;
            seen.AddRange(Ids(page));
            path = page["next"]?.GetValue<string>();
            // Relative to the address called, and still holding what the first request sent.
            if (path is not null)
            {
                Assert.StartsWith(start, path);
            }
        }
        while (path is not null);

        Assert.Equal(new[] { 1, 2, 3, 4, 5 }, seen);
        Assert.Equal(new[] { 3, 4 }, Ids((await Get(page["previous"]!.GetValue<string>())).Page));
        Assert.Equal(start, page["first"]!.GetValue<string>());
        Assert.Equal(new[] { 5 }, Ids((await Get(page["last"]!.GetValue<string>())).Page));
    }

    private static IRequestContext Context(HttpContext http)
    {
        var services = new ServiceCollection();
        services.AddPagingApi();
        var provider = services.BuildServiceProvider();
        provider.GetRequiredService<IHttpContextAccessor>().HttpContext = http;
        return provider.CreateScope().ServiceProvider.GetRequiredService<IRequestContext>();
    }

    [Fact]
    public void ALinkCannotNameAnotherHost()
    {
        var http = new DefaultHttpContext();
        http.Request.Path = "//evil.example/x";

        Assert.Equal("/evil.example/x", Context(http).PathAndQuery);
        Assert.Equal("/evil.example/x?a=1", Context(http).With(("a", "1")).ToString());
    }

    [Fact]
    public void ALinkHoldsNoCharacterAUrlCannot()
    {
        var http = new DefaultHttpContext();
        http.Request.Path = "/x";
        http.Request.QueryString = new QueryString("?q=\"<a b>\"&kept=%26+1");

        Assert.Equal("/x?q=%22%3Ca%20b%3E%22&kept=%26+1", Context(http).PathAndQuery);
    }

    [Fact]
    public async Task ALinkReplacesAValueSentInAnyCasing()
    {
        var (page, _) = await Get("/server/declared/a?SKIP=2&keep=1");

        // Names are matched without regard to case, as the server reads them.
        Assert.Equal("/server/declared/a?keep=1", page["first"]?.GetValue<string>());
    }
}
