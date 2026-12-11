using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Handlers.Tests;

// What a developer writes: a class for each operation.
public sealed class Read : IWidgetsReadHandler
{
    public Task<WidgetsReadResult> HandleAsync(string id, CancellationToken cancellationToken) =>
        Task.FromResult<WidgetsReadResult>(id == "missing"
            ? new WidgetsReadResult.NotFound(new Problem { Message = "no such widget" })
            : new WidgetsReadResult.Ok(new Widget { Id = id, Name = "w" }));
}

public sealed class Create : IWidgetsCreateHandler
{
    public Task<WidgetsCreateResult> HandleAsync(Widget widget, CancellationToken cancellationToken) =>
        Task.FromResult<WidgetsCreateResult>(new WidgetsCreateResult.Created(widget));
}

public sealed class Ping : IHandlersPingHandler
{
    public Task<HandlersPingResult> HandleAsync(CancellationToken cancellationToken) =>
        Task.FromResult<HandlersPingResult>(new HandlersPingResult.NoContent());
}

/// <summary>One handler interface for each operation. Both styles are tested with these.</summary>
public class HandlerTests
{
    private static WebApplication Build(bool all = true)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddHandlersApi();
        builder.Services.AddScoped<IWidgetsReadHandler, Read>();
        builder.Services.AddScoped<IHandlersPingHandler, Ping>();
        if (all)
        {
            builder.Services.AddScoped<IWidgetsCreateHandler, Create>();
        }

        var app = builder.Build();
        app.UseHandlersApi();
        return app;
    }

    private static async Task<(WebApplication App, HttpClient Client)> Serve()
    {
        var app = Build();
        app.MapHandlersApi();
        await app.StartAsync();
        var address = app.Services.GetRequiredService<IServer>()
            .Features.Get<IServerAddressesFeature>()!.Addresses.First();
        return (app, new HttpClient { BaseAddress = new Uri(address) });
    }

    [Fact]
    public async Task CallsTheHandlerOfEachOperation()
    {
        var (app, client) = await Serve();
        await using var _ = app;
        using var __ = client;

        var read = await client.GetAsync("/widgets/a");
        Assert.Equal(HttpStatusCode.OK, read.StatusCode);
        Assert.Equal("a", (await read.Content.ReadFromJsonAsync<Widget>())!.Id);

        var missing = await client.GetAsync("/widgets/missing");
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Equal("no such widget", (await missing.Content.ReadFromJsonAsync<Problem>())!.Message);

        var created = await client.PostAsJsonAsync("/widgets", new Widget { Id = "n", Name = "new" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        Assert.Equal("new", (await created.Content.ReadFromJsonAsync<Widget>())!.Name);

        Assert.Equal(HttpStatusCode.NoContent, (await client.GetAsync("/ping")).StatusCode);
    }

    [Fact]
    public void NamesTheHandlerThatIsNotRegistered()
    {
        using var app = Build(all: false);

        var failure = Assert.Throws<InvalidOperationException>(() => app.MapHandlersApi());
        Assert.Contains("each handler", failure.Message);
        Assert.Contains("IWidgetsCreateHandler", failure.Message);
        Assert.DoesNotContain("IWidgetsReadHandler", failure.Message);
    }

    [Fact]
    public void HasNoInterfaceForAGroup()
    {
        var types = typeof(IWidgetsReadHandler).Assembly.GetTypes().Select(type => type.Name);

        Assert.DoesNotContain("IWidgetsService", types);
        Assert.DoesNotContain("IHandlersService", types);
    }
}
