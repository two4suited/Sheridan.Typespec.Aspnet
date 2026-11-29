using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Shop;
using Xunit;
using V1 = Shop.V1;
using V2 = Shop.V2;

namespace Versioning.Tests;

/// <summary>A service no test calls.</summary>
public class NoService : DispatchProxy
{
    protected override object? Invoke(MethodInfo? method, object?[]? args) =>
        throw new NotImplementedException();
}

public sealed class FirstWidgets : V1.IWidgetsService
{
    private static V1.Widget Widget(string id) =>
        new() { Id = id, Title = "first", Description = "d", Quantity = "one" };

    public Task<V1.WidgetsListResult> ListAsync(CancellationToken cancellationToken) =>
        Task.FromResult<V1.WidgetsListResult>(new V1.WidgetsListResult.Ok([Widget("1")]));

    public Task<V1.WidgetsReadResult> ReadAsync(string id, CancellationToken cancellationToken) =>
        Task.FromResult<V1.WidgetsReadResult>(new V1.WidgetsReadResult.Ok(Widget(id)));

    public Task<V1.WidgetsCreateResult> CreateAsync(V1.Widget body, CancellationToken cancellationToken) =>
        Task.FromResult<V1.WidgetsCreateResult>(new V1.WidgetsCreateResult.Ok(body));

    public Task<V1.WidgetsRemoveResult> RemoveAsync(string id, CancellationToken cancellationToken) =>
        Task.FromResult<V1.WidgetsRemoveResult>(new V1.WidgetsRemoveResult.NoContent());
}

public sealed class SecondWidgets : V2.IWidgetsService
{
    private static V2.Widget Widget(string id) =>
        new() { Id = id, Name = "second", Color = V2.Color.Blue, Quantity = 2 };

    public Task<V2.WidgetsListResult> ListAsync(CancellationToken cancellationToken) =>
        Task.FromResult<V2.WidgetsListResult>(new V2.WidgetsListResult.Ok([Widget("2")]));

    public Task<V2.WidgetsReadResult> ReadAsync(string id, CancellationToken cancellationToken) =>
        Task.FromResult<V2.WidgetsReadResult>(new V2.WidgetsReadResult.Ok(Widget(id)));

    public Task<V2.WidgetsCreateResult> CreateAsync(V2.Widget body, CancellationToken cancellationToken) =>
        Task.FromResult<V2.WidgetsCreateResult>(new V2.WidgetsCreateResult.Ok(body));

    public Task<V2.WidgetsCountResult> CountAsync(CancellationToken cancellationToken) =>
        Task.FromResult<V2.WidgetsCountResult>(new V2.WidgetsCountResult.Ok(2));
}

public sealed class FirstOrders : V1.IOrdersService
{
    public Task<V1.OrdersListResult> ListAsync(V1.Versions apiVersion, CancellationToken cancellationToken) =>
        Task.FromResult<V1.OrdersListResult>(new V1.OrdersListResult.Ok([$"first {apiVersion}"]));
}

public sealed class SecondOrders : V2.IOrdersService
{
    public Task<V2.OrdersListResult> ListAsync(V2.Versions apiVersion, CancellationToken cancellationToken) =>
        Task.FromResult<V2.OrdersListResult>(new V2.OrdersListResult.Ok([$"second {apiVersion}"]));

    public Task<V2.OrdersOpenResult> OpenAsync(V2.Versions apiVersion, CancellationToken cancellationToken) =>
        Task.FromResult<V2.OrdersOpenResult>(new V2.OrdersOpenResult.Ok(["open"]));
}

public sealed class FirstCarts : V1.ICartsService
{
    public Task<V1.CartsListResult> ListAsync(V1.Versions apiVersion, CancellationToken cancellationToken) =>
        Task.FromResult<V1.CartsListResult>(new V1.CartsListResult.Ok(["first"]));
}

public sealed class SecondCarts : V2.ICartsService
{
    public Task<V2.CartsListResult> ListAsync(V2.Versions apiVersion, CancellationToken cancellationToken) =>
        Task.FromResult<V2.CartsListResult>(new V2.CartsListResult.Ok(["second"]));
}

public sealed class FirstStock : V1.IStockService
{
    public Task<V1.StockListResult> ListAsync(CancellationToken cancellationToken) =>
        Task.FromResult<V1.StockListResult>(new V1.StockListResult.Ok([1]));
}

public sealed class SecondStock : V2.IStockService
{
    public Task<V2.StockListResult> ListAsync(CancellationToken cancellationToken) =>
        Task.FromResult<V2.StockListResult>(new V2.StockListResult.Ok([2]));
}

public sealed class Server : IAsyncLifetime
{
    private WebApplication? app;

    public HttpClient Client { get; private set; } = new();

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { EnvironmentName = "Development" });
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddShopApi();
        builder.Services.AddSingleton<V1.IWidgetsService, FirstWidgets>();
        builder.Services.AddSingleton<V2.IWidgetsService, SecondWidgets>();
        builder.Services.AddSingleton<V1.IOrdersService, FirstOrders>();
        builder.Services.AddSingleton<V2.IOrdersService, SecondOrders>();
        builder.Services.AddSingleton<V1.ICartsService, FirstCarts>();
        builder.Services.AddSingleton<V2.ICartsService, SecondCarts>();
        builder.Services.AddSingleton<V1.IStockService, FirstStock>();
        builder.Services.AddSingleton<V2.IStockService, SecondStock>();
        builder.Services.AddSingleton(DispatchProxy.Create<V1.IShelvesService, NoService>());
        builder.Services.AddSingleton(DispatchProxy.Create<V2.IShelvesService, NoService>());
        app = builder.Build();
        app.UseShopApi();
        app.MapShopApi();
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

public class VersionTests(Server server) : IClassFixture<Server>
{
    private async Task<(HttpStatusCode Status, string Body)> Send(
        HttpMethod method, string path, string? json = null, string? version = null)
    {
        using var request = new HttpRequestMessage(method, path);
        if (json is not null)
        {
            request.Content = new StringContent(json, Encoding.UTF8, "application/json");
        }

        if (version is not null)
        {
            request.Headers.Add("Api-Version", version);
        }

        using var response = await server.Client.SendAsync(request);
        return (response.StatusCode, await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task EachVersionAnswersWithItsOwnShape()
    {
        var first = await Send(HttpMethod.Get, "/v1/widgets/a");
        var second = await Send(HttpMethod.Get, "/v2/widgets/a");

        Assert.Equal(
            """{"id":"a","title":"first","description":"d","quantity":"one"}""", first.Body);
        Assert.Equal("""{"id":"a","name":"second","color":"blue","quantity":2}""", second.Body);
    }

    [Fact]
    public async Task EachVersionReadsItsOwnShape()
    {
        // Renamed, made optional and changed in type in version 2.
        const string first = """{"id":"a","title":"t","description":"d","quantity":"3"}""";
        const string second = """{"id":"a","name":"n","quantity":3}""";

        Assert.Equal(HttpStatusCode.OK, (await Send(HttpMethod.Post, "/v1/widgets", first)).Status);
        Assert.Equal(HttpStatusCode.OK, (await Send(HttpMethod.Post, "/v2/widgets", second)).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(HttpMethod.Post, "/v1/widgets", second)).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(HttpMethod.Post, "/v2/widgets", first)).Status);
    }

    [Fact]
    public async Task AddedAndRemovedOperationsAreOnlyInTheirVersions()
    {
        Assert.Equal(HttpStatusCode.NoContent, (await Send(HttpMethod.Delete, "/v1/widgets/a")).Status);
        Assert.Equal(HttpStatusCode.MethodNotAllowed, (await Send(HttpMethod.Delete, "/v2/widgets/a")).Status);
        Assert.Equal("2", (await Send(HttpMethod.Get, "/v2/widgets/count")).Body);
        // In version 1 this is the widget called "count".
        Assert.Contains("\"id\":\"count\"", (await Send(HttpMethod.Get, "/v1/widgets/count")).Body);
        Assert.Equal(HttpStatusCode.NotFound, (await Send(HttpMethod.Get, "/widgets")).Status);
        Assert.Equal(HttpStatusCode.NotFound, (await Send(HttpMethod.Get, "/v3/widgets")).Status);
    }

    [Fact]
    public async Task AQueryValueChoosesTheVersion()
    {
        Assert.Equal("""["first V1"]""", (await Send(HttpMethod.Get, "/orders?api-version=v1")).Body);
        Assert.Equal("""["second V2"]""", (await Send(HttpMethod.Get, "/orders?api-version=v2")).Body);
        Assert.Equal("""["open"]""", (await Send(HttpMethod.Get, "/orders/open?api-version=v2")).Body);
    }

    [Theory]
    [InlineData("/orders")]
    [InlineData("/orders?api-version=v3")]
    [InlineData("/orders?api-version=V1")]
    // Added in version 2, so no other version answers it, although nothing competes for the route.
    [InlineData("/orders/open?api-version=v1")]
    [InlineData("/orders/open")]
    public async Task ARequestForNoVersionOfARouteIsNotFound(string path)
    {
        Assert.Equal(HttpStatusCode.NotFound, (await Send(HttpMethod.Get, path)).Status);
    }

    [Fact]
    public async Task AHeaderChoosesTheVersion()
    {
        Assert.Equal("""["first"]""", (await Send(HttpMethod.Get, "/carts", version: "v1")).Body);
        Assert.Equal("""["second"]""", (await Send(HttpMethod.Get, "/carts", version: "v2")).Body);
        Assert.Equal(HttpStatusCode.NotFound, (await Send(HttpMethod.Get, "/carts")).Status);
    }

    [Fact]
    public async Task APathParameterChoosesTheVersion()
    {
        Assert.Equal("[1]", (await Send(HttpMethod.Get, "/v1/stock")).Body);
        Assert.Equal("[2]", (await Send(HttpMethod.Get, "/v2/stock")).Body);
        Assert.Equal(HttpStatusCode.NotFound, (await Send(HttpMethod.Get, "/v3/stock")).Status);
    }

    [Fact]
    public async Task EachVersionHasADocumentOfItsOwn()
    {
        var first = JsonNode.Parse((await Send(HttpMethod.Get, "/openapi/v1.json")).Body)!;
        var second = JsonNode.Parse((await Send(HttpMethod.Get, "/openapi/v2.json")).Body)!;

        Assert.Equal(
            ["/carts", "/orders", "/v1/shelves", "/v1/stock", "/v1/widgets", "/v1/widgets/{id}"],
            first["paths"]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal(
            ["/carts", "/orders", "/orders/open", "/v2/shelves", "/v2/stock", "/v2/widgets",
                "/v2/widgets/count", "/v2/widgets/{id}"],
            second["paths"]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
        // Operations are named as in the spec's own document of the version.
        Assert.Equal("Widgets_list", first["paths"]!["/v1/widgets"]!["get"]!["operationId"]!.ToString());
        Assert.Equal("Widgets_list", second["paths"]!["/v2/widgets"]!["get"]!["operationId"]!.ToString());
        Assert.Contains("title", first["components"]!["schemas"]!.ToJsonString());
        Assert.DoesNotContain("\"title\":{\"type\"", second["components"]!["schemas"]!.ToJsonString());
    }
}
