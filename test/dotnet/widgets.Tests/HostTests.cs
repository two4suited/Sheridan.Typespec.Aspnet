using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Widgets.Tests;

/// <summary>Widgets held in memory, in place of the scaffolded stub.</summary>
public sealed class MemoryStore : IWidgetStoreService
{
    private readonly Dictionary<string, Widget> widgets = new();

    public Task<WidgetStoreListResult> ListAsync(int limit, CancellationToken cancellationToken) =>
        Task.FromResult<WidgetStoreListResult>(
            new WidgetStoreListResult.Ok([.. widgets.Values.Take(limit)]));

    public Task<WidgetStoreReadResult> ReadAsync(string id, CancellationToken cancellationToken) =>
        Task.FromResult<WidgetStoreReadResult>(
            widgets.TryGetValue(id, out var found)
                ? new WidgetStoreReadResult.Ok(found)
                : new WidgetStoreReadResult.NotFound(Missing(id)));

    public Task<WidgetStoreCreateResult> CreateAsync(
        WidgetCreate widget, CancellationToken cancellationToken)
    {
        var id = (widgets.Count + 1).ToString();
        widgets[id] = new Widget { Id = id, Name = widget.Name, Weight = widget.Weight };
        return Task.FromResult<WidgetStoreCreateResult>(
            new WidgetStoreCreateResult.Created(widgets[id], $"/widgets/{id}"));
    }

    public Task<WidgetStoreReplaceResult> ReplaceAsync(
        string id, WidgetCreateOrUpdate widget, CancellationToken cancellationToken)
    {
        if (!widgets.ContainsKey(id))
        {
            return Task.FromResult<WidgetStoreReplaceResult>(
                new WidgetStoreReplaceResult.NotFound(Missing(id)));
        }

        widgets[id] = new Widget { Id = id, Name = widget.Name, Weight = widget.Weight };
        return Task.FromResult<WidgetStoreReplaceResult>(new WidgetStoreReplaceResult.Ok(widgets[id]));
    }

    public Task<WidgetStoreRemoveResult> RemoveAsync(string id, CancellationToken cancellationToken) =>
        Task.FromResult<WidgetStoreRemoveResult>(
            widgets.Remove(id)
                ? new WidgetStoreRemoveResult.NoContent()
                : new WidgetStoreRemoveResult.NotFound(Missing(id)));

    private static Problem Missing(string id) => new() { Message = $"No widget {id}." };
}

/// <summary>A store that answers with what its request context says.</summary>
public sealed class TellingStore(IRequestContext request) : IWidgetStoreService
{
    public Task<WidgetStoreListResult> ListAsync(int limit, CancellationToken cancellationToken)
    {
        request.AddResponseHeader(
            "x-seen", $"{request.Method} {request.Path} {request.Headers["X-From"][0]} {limit}");
        return Task.FromResult<WidgetStoreListResult>(new WidgetStoreListResult.Ok([]));
    }

    public Task<WidgetStoreReadResult> ReadAsync(string id, CancellationToken cancellationToken) =>
        throw new NotImplementedException();

    public Task<WidgetStoreCreateResult> CreateAsync(
        WidgetCreate widget, CancellationToken cancellationToken) => throw new NotImplementedException();

    public Task<WidgetStoreReplaceResult> ReplaceAsync(
        string id, WidgetCreateOrUpdate widget, CancellationToken cancellationToken) =>
        throw new NotImplementedException();

    public Task<WidgetStoreRemoveResult> RemoveAsync(string id, CancellationToken cancellationToken) =>
        throw new NotImplementedException();
}

/// <summary>A service is told of the request it serves.</summary>
public class RequestContextTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task GivesAServiceItsRequest()
    {
        using var client = factory
            .WithWebHostBuilder(builder => builder.ConfigureTestServices(
                services => services.AddScoped<IWidgetStoreService, TellingStore>()))
            .CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/widgets");
        request.Headers.Add("x-from", "test");

        using var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("GET /widgets test 10", Assert.Single(response.Headers.GetValues("x-seen")));
    }
}

/// <summary>The scaffolded host as it is, with its stubs.</summary>
public class ScaffoldedHostTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
{
    [Theory]
    [InlineData("GET", "/widgets", false)]
    [InlineData("GET", "/widgets/1", false)]
    [InlineData("POST", "/widgets", true)]
    [InlineData("PUT", "/widgets/1", true)]
    [InlineData("DELETE", "/widgets/1", false)]
    public async Task AnswersEveryRoute(string method, string path, bool body)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (body)
        {
            request.Content = JsonContent.Create(new { name = "sprocket", weight = 1 });
        }

        using var response = await factory.CreateClient().SendAsync(request);

#if MOCKS
        Assert.True(response.IsSuccessStatusCode, response.StatusCode.ToString());
#else
        Assert.Equal(HttpStatusCode.NotImplemented, response.StatusCode);
#endif
    }
}

/// <summary>The host with a real implementation put in place of the stub.</summary>
public class WidgetTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task CreatesReadsReplacesAndRemovesAWidget()
    {
        using var client = factory
            .WithWebHostBuilder(builder => builder.ConfigureTestServices(
                services => services.AddSingleton<IWidgetStoreService, MemoryStore>()))
            .CreateClient();

        using var created = await client.PostAsJsonAsync("/widgets", new { name = "cog", weight = 2 });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var location = created.Headers.Location!.ToString();

        Assert.Equal(
            """{"id":"1","name":"cog","weight":2}""", await client.GetStringAsync(location));

        using var replaced = await client.PutAsJsonAsync(location, new { name = "gear", weight = 3 });
        Assert.Equal(HttpStatusCode.OK, replaced.StatusCode);
        Assert.Contains("gear", await client.GetStringAsync("/widgets?limit=1"));

        using var invalid = await client.PostAsJsonAsync("/widgets", new { name = "", weight = -1 });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);

        using var removed = await client.DeleteAsync(location);
        Assert.Equal(HttpStatusCode.NoContent, removed.StatusCode);
        using var missing = await client.GetAsync(location);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Equal("""{"message":"No widget 1."}""", await missing.Content.ReadAsStringAsync());
    }
}
