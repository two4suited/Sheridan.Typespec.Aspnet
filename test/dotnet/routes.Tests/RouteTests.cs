using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Routes.Tests;

#if STUBS
/// <summary>Serves the API with its stubs, and names the handler that answered in a header.</summary>
public sealed class Server : IAsyncLifetime
{
    private WebApplication? app;

    public HttpClient Client { get; private set; } = new();

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddRoutesApi();
        foreach (var type in typeof(Server).Assembly.GetTypes())
        {
            if (type.Namespace == "Routes.Api.Services" && type.IsClass && !type.IsNested)
            {
                builder.Services.AddScoped(Assert.Single(type.GetInterfaces()), type);
            }
        }

        app = builder.Build();
        app.Use((context, next) =>
        {
            context.Response.OnStarting(() =>
            {
                var endpoint = context.GetEndpoint();
                if (endpoint is not null)
                {
                    context.Response.Headers["x-endpoint"] = endpoint.DisplayName;
                    context.Response.Headers["x-tags"] = string.Join(
                        ",", endpoint.Metadata.GetMetadata<ITagsMetadata>()?.Tags ?? []);
                }

                return Task.CompletedTask;
            });
            return next(context);
        });
        app.UseRoutesApi();
        app.MapRoutesApi();
        await app.StartAsync();
        var address = app.Services.GetRequiredService<IServer>()
            .Features.Get<IServerAddressesFeature>()!.Addresses.First();
        Client = new HttpClient { BaseAddress = new Uri(address) };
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

public class RouteTests(Server server) : IClassFixture<Server>
{
    private static string Header(HttpResponseMessage response, string name) =>
        response.Headers.TryGetValues(name, out var values) ? string.Join(",", values) : "";

    private async Task Reaches(HttpRequestMessage request, string handler)
    {
        using var response = await server.Client.SendAsync(request);

        // A stub answers 501, and one with sample data its first success.
#if MOCKS
        Assert.True(response.IsSuccessStatusCode, response.StatusCode.ToString());
#else
        Assert.Equal(HttpStatusCode.NotImplemented, response.StatusCode);
#endif
#if CONTROLLERS
        Assert.Contains($".{handler} (", Header(response, "x-endpoint"));
#else
        Assert.EndsWith($"=> {handler}", Header(response, "x-endpoint"));
#endif
    }

    [Theory]
    [InlineData("GET", "/orgs/a/widgets", "ListAsync")]
    [InlineData("GET", "/orgs/a/widgets/1", "ReadAsync")]
    [InlineData("DELETE", "/orgs/a/widgets/1", "RemoveAsync")]
    [InlineData("HEAD", "/orgs/a/widgets/1", "ExistsAsync")]
    [InlineData("GET", "/orgs/a/widgets/search", "SearchAsync")]
    [InlineData("POST", "/orgs/a/widgets/1:activate", "ActivateAsync")]
    [InlineData("GET", "/files/a/b/c", "DownloadAsync")]
    [InlineData("GET", "/files/report.json", "JsonAsync")]
    [InlineData("GET", "/pages", "ReadAsync")]
    [InlineData("GET", "/pages/2", "ReadAsync")]
    [InlineData("GET", "/shared?by=name", "ByNameAsync")]
    [InlineData("GET", "/shared?by=date", "ByDateAsync")]
    [InlineData("GET", "/literal?kind=a", "KindAAsync")]
    [InlineData("GET", "/literal?kind=b", "KindBAsync")]
    public Task ReachesTheOperationOfARoute(string method, string path, string handler) =>
        Reaches(new HttpRequestMessage(new HttpMethod(method), path), handler);

    [Theory]
    [InlineData("short", "ShortAsync")]
    [InlineData("long", "LongAsync")]
    public Task ChoosesByHeader(string format, string handler)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/shared/format");
        request.Headers.Add("x-format", format);
        return Reaches(request, handler);
    }

    [Theory]
    [InlineData("text/plain", "TextAsync")]
    [InlineData("application/json", "DataAsync")]
    public Task ChoosesByContentType(string type, string handler) =>
        Reaches(
            new HttpRequestMessage(HttpMethod.Post, "/shared/body")
            {
                Content = new StringContent("{\"name\":\"a\"}", Encoding.UTF8, type),
            },
            handler);

    [Theory]
    [InlineData("/shared")]
    [InlineData("/shared?by=size")]
    [InlineData("/shared?by=name&by=date")]
    [InlineData("/shared/format")]
    [InlineData("/literal")]
    public async Task FindsNothingWhenNoOperationMatches(string path)
    {
        using var response = await server.Client.GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Theory]
    [InlineData("application/json", "ReplaceAsync")]
    [InlineData("application/merge-patch+json", "MergeAsync")]
    public Task TellsJsonFromAMergePatch(string type, string handler) =>
        Reaches(
            new HttpRequestMessage(HttpMethod.Post, "/documents")
            {
                Content = new StringContent("{\"name\":\"a\"}", Encoding.UTF8, type),
            },
            handler);

    [Theory]
    [InlineData("application/xml", HttpStatusCode.UnsupportedMediaType)]
    // ASP.NET Core takes this for JSON, but no operation declares it.
    [InlineData("application/other+json", HttpStatusCode.NotFound)]
    // Without a content type, nothing says which operation is meant.
    [InlineData(null, HttpStatusCode.NotFound)]
    public async Task RefusesAnotherContentType(string? type, HttpStatusCode status)
    {
        var content = new ByteArrayContent([1]);
        if (type is not null)
        {
            content.Headers.ContentType = new(type);
        }

        using var response = await server.Client.PostAsync("/shared/body", content);

        Assert.Equal(status, response.StatusCode);
    }

#if !CONTROLLERS
    [Theory]
    [InlineData("/orgs/a/widgets", "Catalog")]
    [InlineData("/orgs/a/widgets/search", "Catalog,Search")]
    [InlineData("/files/a", "Files")]
    public async Task TagsEndpoints(string path, string tags)
    {
        using var response = await server.Client.GetAsync(path);

        Assert.Equal(tags, Header(response, "x-tags"));
    }
#endif
}
#endif
