using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Binding.Tests;

/// <summary>The arguments of the last call, as JSON, without the cancellation token.</summary>
public sealed class Calls
{
    public string? Last { get; set; }
}

/// <summary>A service that records what each method is given, and implements nothing.</summary>
public class Recorder : DispatchProxy
{
    public Calls Calls = new();

    protected override object? Invoke(MethodInfo? method, object?[]? args)
    {
        var given = method!.GetParameters()
            .Zip(args!)
            .SkipLast(1)
            .ToDictionary(pair => pair.First.Name!, pair => pair.Second);
        Calls.Last = JsonSerializer.Serialize(given);
        throw new NotImplementedException();
    }
}

public sealed class Server : IAsyncLifetime
{
    private WebApplication? app;

    public Calls Calls { get; } = new();

    public HttpClient Client { get; private set; } = new();

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddBindingApi();
        var echo = DispatchProxy.Create<IEchoService, Recorder>();
        ((Recorder)(object)echo).Calls = Calls;
        builder.Services.AddSingleton(echo);
        app = builder.Build();
        app.UseBindingApi();
        app.MapBindingApi();
        await app.StartAsync();
        var address = app.Services.GetRequiredService<IServer>()
            .Features.Get<IServerAddressesFeature>()!.Addresses.First();
        // Cookies are written by the tests themselves.
        Client = new HttpClient(new HttpClientHandler { UseCookies = false })
        {
            BaseAddress = new Uri(address),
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

public class BindingTests(Server server) : IClassFixture<Server>
{
    private async Task<(HttpStatusCode Status, string? Received)> Send(HttpRequestMessage request)
    {
        server.Calls.Last = null;
        using var response = await server.Client.SendAsync(request);
        return (response.StatusCode, server.Calls.Last);
    }

    private static HttpRequestMessage Request(
        string method, string path, string? body = null, string type = "application/json",
        params (string Name, string Value)[] headers)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (body is not null)
        {
            request.Content = new StringContent(body, Encoding.UTF8, type);
        }

        foreach (var (name, value) in headers)
        {
            request.Headers.Add(name, value);
        }

        return request;
    }

    private async Task Receives(HttpRequestMessage request, string expected)
    {
        var (status, received) = await Send(request);

        // The recorder answers 501 once it has the arguments.
        Assert.Equal(HttpStatusCode.NotImplemented, status);
        using var wanted = JsonDocument.Parse(expected);
        using var found = JsonDocument.Parse(received!);
        foreach (var property in wanted.RootElement.EnumerateObject())
        {
            var value = found.RootElement.GetProperty(property.Name);
            Assert.True(
                JsonElement.DeepEquals(property.Value, value),
                $"{property.Name}: expected {property.Value.GetRawText()}, got {value.GetRawText()}");
        }
    }

    private async Task Refuses(HttpRequestMessage request)
    {
        var (status, received) = await Send(request);

        Assert.Equal(HttpStatusCode.BadRequest, status);
        Assert.Null(received);
    }

    [Fact]
    public Task BindsPathValues() => Receives(
        Request("GET", "/echo/path/7/2024-05-06/dark-blue"),
        """{"id":7,"day":"2024-05-06","color":"dark-blue"}""");

    [Fact]
    public Task BindsQueryValues() => Receives(
        Request("GET", "/echo/query?text=a%20b&count=5&flag=true&price=1.5"
            + "&at=2024-05-06T07:08:09Z&stamp=0&wait=90&period=PT1M&color=red&level=2"
            + "&size=huge&sku=x1&link=https://example.com/&blob=AQI%3D&page-size=3"),
        """
        {"text":"a b","count":5,"flag":true,"price":1.5,"at":"2024-05-06T07:08:09+00:00",
         "stamp":"1970-01-01T00:00:00+00:00","wait":"00:01:30","period":"00:01:00","color":"red",
         "level":2,"size":"huge","sku":"x1","link":"https://example.com/",
         "blob":"AQI=","pageSize":3}
        """);

    [Fact]
    public Task LeavesOutWhatIsNotSent() => Receives(
        Request("GET", "/echo/query?text="),
        """
        {"text":"","count":null,"flag":null,"price":null,"at":null,"stamp":null,"wait":null,
         "color":null,"level":null,"size":null,"sku":null,"link":null,"blob":null,"pageSize":null}
        """);

    [Theory]
    [InlineData("/echo/query")]
    [InlineData("/echo/query?text=a&count=many")]
    [InlineData("/echo/query?text=a&at=2024-05-06")]
    [InlineData("/echo/query?text=a&at=2024-05-06T07:08:09")]
    [InlineData("/echo/query?text=a&stamp=soon")]
    [InlineData("/echo/query?text=a&period=00:01:00")]
    [InlineData("/echo/query?text=a&color=green")]
    [InlineData("/echo/query?text=a&color=1")]
    [InlineData("/echo/query?text=a&color=Red")]
    [InlineData("/echo/query?text=a&color=Red%2C%20DarkBlue")]
    [InlineData("/echo/query?text=a&color=red,dark-blue")]
    [InlineData("/echo/query?text=a&color=%20red")]
    [InlineData("/echo/query?text=a&color=red%20")]
    [InlineData("/echo/path/1/2024-05-06/red,dark-blue")]
    [InlineData("/echo/lists?numbers=1&repeated=a&colors=red,%20dark-blue")]
    [InlineData("/echo/query?text=a&level=3")]
    [InlineData("/echo/path/x/2024-05-06/red")]
    [InlineData("/echo/path/1/yesterday/red")]
    [InlineData("/echo/lists?numbers=a")]
    public Task RefusesWhatCannotBeRead(string path) => Refuses(Request("GET", path));

    [Fact]
    public Task SuppliesDefaults() => Receives(
        Request("GET", "/echo/defaults"),
        """
        {"limit":20,"name":"all","color":"dark-blue","since":"2020-01-02","deep":true,"theme":"light"}
        """);

    [Fact]
    public Task PrefersWhatIsSentToADefault() => Receives(
        Request("GET", "/echo/defaults?limit=1&name=one&color=red&since=2024-01-01", headers:
            [("x-deep", "false"), ("Cookie", "theme=dark")]),
        """
        {"limit":1,"name":"one","color":"red","since":"2024-01-01","deep":false,"theme":"dark"}
        """);

    [Fact]
    public Task BindsLists() => Receives(
        Request("GET", "/echo/lists?joined=a,b&repeated=c&repeated=d,e&numbers=1&numbers=2&colors=red,dark-blue",
            headers: [("x-ids", "3, 4")]),
        """
        {"joined":["a","b"],"repeated":["c","d,e"],"numbers":[1,2],"colors":["red","dark-blue"],"ids":[3,4]}
        """);

    [Fact]
    public Task BindsEmptyAndMissingLists() => Receives(
        Request("GET", "/echo/lists?joined="),
        """{"joined":[],"repeated":null,"numbers":[],"colors":null,"ids":null}""");

    [Fact]
    public Task BindsHeadersAndCookies() => Receives(
        Request("GET", "/echo/headers", headers:
        [
            ("x-name", "n"), ("x-at", "Mon, 06 May 2024 07:08:09 GMT"), ("x-count", "2"),
            ("Cookie", "session=s; visits=9"),
        ]),
        """
        {"name":"n","at":"2024-05-06T07:08:09+00:00","count":2,"session":"s","visits":9}
        """);

    [Fact]
    public Task ReadsListsOfHttpDatesAndTheirDefaults() => Receives(
        Request("GET", "/echo/dates?count=1", headers:
        [
            ("x-ats", "Mon, 06 May 2024 07:08:09 GMT, Tue, 07 May 2024 07:08:09 GMT"),
        ]),
        """
        {"ats":["2024-05-06T07:08:09+00:00","2024-05-07T07:08:09+00:00"],
         "since":"2024-05-06T07:08:09+00:00","count":1}
        """);

    [Fact]
    public Task RefusesAMissingValueThatMayBeNull() => Refuses(
        Request("GET", "/echo/dates", headers: [("x-ats", "Mon, 06 May 2024 07:08:09 GMT")]));

    [Fact]
    public async Task ReadsTextInItsCharacterSet()
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/echo/text")
        {
            Content = new StringContent("café", Encoding.Latin1, "text/plain"),
        };

        await Receives(request, """{"note":"café"}""");
    }

    [Theory]
    [InlineData("x-name", "n")]
    [InlineData("Cookie", "session=s")]
    public Task RefusesAMissingHeaderOrCookie(string name, string value) =>
        Refuses(Request("GET", "/echo/headers", headers: [(name, value)]));

    [Theory]
    [InlineData("/echo/rest/a/b", """{"rest":"a/b"}""")]
    [InlineData("/echo/optional", """{"page":null}""")]
    [InlineData("/echo/optional/4", """{"page":4}""")]
    public Task BindsTheRestAndOptionalSegments(string path, string expected) =>
        Receives(Request("GET", path), expected);

    [Theory]
    [InlineData("POST", "/echo/body")]
    [InlineData("DELETE", "/echo/delete")]
    [InlineData("GET", "/echo/get")]
    public Task BindsABody(string method, string path) => Receives(
        Request(method, path, """{"name":"w"}"""),
        """{"widget":{"name":"w"}}""");

    [Fact]
    public Task AllowsAnOptionalBodyToBeLeftOut() =>
        Receives(Request("POST", "/echo/maybe"), """{"widget":null}""");

    [Theory]
    [InlineData(null)]
    [InlineData("{")]
    [InlineData("{}")]
    public Task RefusesABadBody(string? body) =>
        Refuses(Request("POST", "/echo/body", body ?? ""));

    [Fact]
    public async Task BindsAMergePatch()
    {
        var (status, received) = await Send(
            Request("PATCH", "/echo/patch", """{"name":"n"}""", "application/merge-patch+json"));

        Assert.Equal(HttpStatusCode.NotImplemented, status);
        Assert.NotNull(received);
    }

    [Fact]
    public Task BindsText() => Receives(
        Request("POST", "/echo/text", "plain words", "text/plain"),
        """{"note":"plain words"}""");

    [Fact]
    public Task BindsBytes() => Receives(
        Request("POST", "/echo/bytes", "ab", "application/octet-stream"),
        """{"data":"YWI="}""");

    [Fact]
    public async Task RefusesTextSentAsSomethingElse()
    {
        var (status, _) = await Send(Request("POST", "/echo/text", "{}"));

        Assert.Equal(HttpStatusCode.UnsupportedMediaType, status);
    }
}
