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
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Binding.Tests;

/// <summary>The arguments of the last call, as JSON, without the cancellation token.</summary>
public sealed class Calls
{
    public string? Last { get; set; }

    /// <summary>What the next call throws, in place of saying it is not implemented.</summary>
    public Exception? Failure { get; set; }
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
        var failure = Calls.Failure;
        Calls.Failure = null;
        throw failure ?? new NotImplementedException();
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
        app.Use((context, next) => context.Request.Headers.TryGetValue("x-throw", out var message)
            ? throw new BadHttpRequestException(
                message.ToString(), new JsonException("missing required properties: 'token'."))
            : next(context));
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

    [Theory]
    [InlineData("/echo/delimited?pipes=a|b%7Cc&spaces=1%202", """{"pipes":["a","b","c"],"spaces":[1,2]}""")]
    [InlineData("/echo/delimited?pipes=a&spaces=1+2&lines=x%0Ay", """{"pipes":["a"],"spaces":[1,2],"lines":["x","y"]}""")]
    [InlineData("/echo/delimited?pipes=a%7Cb,c&spaces=", """{"pipes":["a","b,c"],"spaces":[]}""")]
    public Task BindsDelimitedQueryLists(string path, string expected) =>
        Receives(Request("GET", path), expected);

    [Fact]
    public Task BindsNumbers() =>
        Receives(
            Request("GET", "/echo/numbers/-1.5e3?d=1000.5&f=3.4e38&many=1&many=2.5&list=1,5",
                headers: [("x-ratio", "0.5"), ("Cookie", "level=2")]),
            """{"v":-1500,"d":1000.5,"f":3.4e38,"many":[1,2.5],"list":[1,5],"ratio":0.5,"level":2}""");

    [Theory]
    // A thousands separator would make "1,5" the number 15.
    [InlineData("/echo/numbers/1,5")]
    [InlineData("/echo/numbers/1?d=1,5")]
    [InlineData("/echo/numbers/1?d=1,000,5")]
    [InlineData("/echo/numbers/1?f=1,000")]
    [InlineData("/echo/numbers/1?many=1,5")]
    // Two values of one parameter are read as both with a comma between them.
    [InlineData("/echo/numbers/1?d=1&d=5")]
    [InlineData("/echo/numbers/1?d=1&d=")]
    // An empty item of a list is not 0.
    [InlineData("/echo/numbers/1?many=1&many=")]
    [InlineData("/echo/numbers/1?d=5-")]
    // Neither NaN nor a number too large for its type.
    [InlineData("/echo/numbers/NaN")]
    [InlineData("/echo/numbers/1?f=NaN")]
    [InlineData("/echo/numbers/1?f=1e39")]
    [InlineData("/echo/numbers/1?many=Infinity")]
    [InlineData("/echo/numbers/1?list=1,1e400")]
    public Task RefusesNumbersThatAreNotThose(string path) => Refuses(Request("GET", path));

    [Theory]
    [InlineData("x-ratio", "1,5")]
    [InlineData("x-ratio", "-Infinity")]
    [InlineData("Cookie", "level=NaN")]
    [InlineData("Cookie", "level=1e400")]
    public Task RefusesNumbersOfHeadersAndCookies(string name, string value) =>
        Refuses(Request("GET", "/echo/numbers/1", headers: [(name, value)]));

    [Theory]
    [InlineData("/echo/numbers", """{"ratio":1e400}""")]
    [InlineData("/echo/numbers", """{"ratio":"NaN"}""")]
    [InlineData("/echo/numbers", """{"text":"NaN"}""")]
    [InlineData("/echo/numbers", """{"text":"-Infinity"}""")]
    [InlineData("/echo/numbers", """{"lists":{"a":[1,1e39]}}""")]
    [InlineData("/echo/numbers", """{"more":1e400}""")]
    [InlineData("/echo/number-list", "[1e39]")]
    public Task RefusesNumbersOfABodyThatAreNotFinite(string path, string body) =>
        Refuses(Request("POST", path, body));

    [Fact]
    public Task BindsTheLargestNumbersOfABody() =>
        Receives(
            Request("POST", "/echo/number-list", "[3.4e38,-3.4e38]"),
            """{"numbers":[3.4e38,-3.4e38]}""");

    [Theory]
    [InlineData("/echo/record-simple/a,1,b,2", """{"rec":{"a":1,"b":2}}""")]
    [InlineData("/echo/record-simple-exploded/a=1,b=2", """{"rec":{"a":1,"b":2}}""")]
    [InlineData("/echo/record-label.a,1,b,2", """{"rec":{"a":1,"b":2}}""")]
    [InlineData("/echo/record-label-exploded.a=1.b=2", """{"rec":{"a":1,"b":2}}""")]
    [InlineData("/echo/record-matrix;rec=a,1,b,2", """{"rec":{"a":1,"b":2}}""")]
    [InlineData("/echo/record-matrix-exploded;a=1;b=2", """{"rec":{"a":1,"b":2}}""")]
    [InlineData("/echo/record-path/a,1,b,2", """{"rec":{"a":1,"b":2}}""")]
    [InlineData("/echo/record-path-exploded/a=1/b=2", """{"rec":{"a":1,"b":2}}""")]
    [InlineData("/echo/path-list/1/2/3", """{"ids":[1,2,3]}""")]
    [InlineData("/echo/path-list/7", """{"ids":[7]}""")]
    [InlineData("/echo/path-list-optional/7", """{"ids":[7]}""")]
    // A route with no segments for the list matches its catch-all with nothing in it.
    [InlineData("/echo/path-list-optional", """{"ids":null}""")]
    [InlineData("/echo/model-label-exploded.field=status.value=5", """{"pair":{"field":"status","value":5}}""")]
    [InlineData("/echo/model-label-exploded.field=status", """{"pair":{"field":"status"}}""")]
    [InlineData("/echo/model-simple/field,status,value,5", """{"pair":{"field":"status","value":5}}""")]
    [InlineData("/echo/record-query?rec=a,1,b,2", """{"rec":{"a":1,"b":2}}""")]
    [InlineData("/echo/record-query-exploded?a=1&b=2", """{"rec":{"a":1,"b":2}}""")]
    [InlineData("/echo/model-query?pair=field,status,value,5", """{"pair":{"field":"status","value":5}}""")]
    [InlineData("/echo/model-query-exploded?field=status&value=5&other=x", """{"pair":{"field":"status","value":5},"other":"x"}""")]
    // The names of the query are matched ignoring case, as those ASP.NET Core binds are.
    [InlineData("/echo/model-query-exploded?Field=status&VALUE=5&Other=x", """{"pair":{"field":"status","value":5},"other":"x"}""")]
    // A matrix writes an empty value without the "=".
    [InlineData("/echo/record-text-matrix;a;b=2", """{"rec":{"a":"","b":"2"}}""")]
    [InlineData("/echo/record-text-matrix;a=;b", """{"rec":{"a":"","b":""}}""")]
    // A model's property is read by its wire name, which is the JSON name after @encodedName.
    [InlineData("/echo/model-limited-exploded?name=ab&wire-id=5", """{"named":{"name":"ab","wire-id":5}}""")]
    [InlineData("/echo/record-limited?rec=a,10", """{"rec":{"a":10}}""")]
    [InlineData("/echo/record-limited-exploded?a=1&b=10", """{"rec":{"a":1,"b":10}}""")]
    [InlineData("/echo/model-limited-simple/name,ab,size,9", """{"named":{"name":"ab","size":9}}""")]
    public Task BindsRecordsAndModels(string path, string expected) =>
        Receives(Request("GET", path), expected);

    [Theory]
    // A required list needs at least one segment.
    [InlineData("/echo/path-list")]
    [InlineData("/echo/record-simple/a,1,b")]
    [InlineData("/echo/record-simple/a,x")]
    [InlineData("/echo/record-simple/a,1,a,2")]
    [InlineData("/echo/record-simple-exploded/a,1")]
    [InlineData("/echo/record-label-exploded.a=1.a=2")]
    [InlineData("/echo/model-simple/field,status,value,x")]
    [InlineData("/echo/model-simple/value,5")]
    [InlineData("/echo/model-query-exploded?value=5")]
    [InlineData("/echo/record-query-exploded?a=1&a=2")]
    [InlineData("/echo/record-query-exploded?a=1&A=2")]
    [InlineData("/echo/record-text-matrix;a;a=1")]
    [InlineData("/echo/record-simple-exploded/a")]
    // The limits of the values of a record, and of the properties of a model, are checked.
    [InlineData("/echo/record-limited?rec=a,99")]
    [InlineData("/echo/record-limited?rec=a,1,b,11")]
    [InlineData("/echo/record-limited-exploded?a=99")]
    [InlineData("/echo/model-limited?named=name,a")]
    [InlineData("/echo/model-limited?named=name,ab,size,10")]
    [InlineData("/echo/model-limited-exploded?name=a")]
    [InlineData("/echo/model-limited-exploded?name=ab&size=10")]
    [InlineData("/echo/model-limited-simple/name,a")]
    public Task RefusesBadRecordsAndModels(string path) => Refuses(Request("GET", path));

    [Fact]
    public async Task LeavesAnOptionalRecordOutOfTheQuery() => await Receives(
        Request("GET", "/echo/record-query"), """{"rec":null}""");

    [Fact]
    public async Task BindsADelimitedHeaderList()
    {
        await Receives(
            Request("GET", "/echo/delimited?pipes=a&spaces=1", headers: ("x-pipes", "p|q")),
            """{"piped":["p","q"]}""");
        // Items are trimmed as those of a comma list are.
        await Receives(
            Request("GET", "/echo/delimited?pipes=a&spaces=1", headers: ("x-pipes", "p | q")),
            """{"piped":["p","q"]}""");
        await Refuses(Request("GET", "/echo/delimited?pipes=a&spaces=1%7C2"));
    }

    [Fact]
    public async Task RoundTripsDelimitedProperties()
    {
        await Receives(
            Request("POST", "/echo/delimited-body",
                """{"tags":"a|b","colors":"red dark-blue","lines":"x\ny","sizes":"small,huge"}"""),
            """{"body":{"tags":"a|b","colors":"red dark-blue","lines":"x\ny","sizes":"small,huge"}}""");
        await Receives(
            Request("POST", "/echo/delimited-body", """{"tags":"","colors":"","sizes":""}"""),
            """{"body":{"tags":"","colors":"","sizes":""}}""");
        // The text of one item is not a color.
        await Refuses(Request(
            "POST", "/echo/delimited-body", """{"tags":"a","colors":"red|blue","sizes":""}"""));
        // A list is written as text.
        await Refuses(Request(
            "POST", "/echo/delimited-body", """{"tags":["a"],"colors":"","sizes":""}"""));
    }

    [Fact]
    public async Task ReadsABodyOfBase64UrlBytes()
    {
        // Text that standard base64 would not read.
        await Receives(Request("POST", "/echo/base64url", "\"-_8\""), "{\"data\":\"+/8=\"}");
        await Refuses(Request("POST", "/echo/base64url", "\"+/8=\""));
        await Receives(Request("POST", "/echo/base64url-null", "\"-_8\""), "{\"data\":\"+/8=\"}");
        await Receives(Request("POST", "/echo/base64url-null", "null"), "{\"data\":null}");
    }

    [Fact]
    public async Task AcceptsNoBodyWhereVisibilityLeavesItNothing()
    {
        await Receives(Request("GET", "/echo/unseen"), "{\"input\":null}");
        // Nor is its content type asked for.
        await Receives(Request("GET", "/echo/unseen-typed"), "{\"input\":null}");
    }

    // What was wrong is said without the types of the server, and by the names on the wire.
    [Theory]
    [InlineData("/echo/query", null, "The value \"text\" is required.")]
    [InlineData("/echo/query?text=a&count=x", null, "The value \"count\" is not valid.")]
    [InlineData("/echo/query?text=a&page-size=x", null, "The value \"page-size\" is not valid.")]
    [InlineData("/echo/defaults", "maybe", "The value \"x-deep\" is not valid.")]
    [InlineData("/echo/optional/x", null, "The value \"page\" is not valid.")]
    public async Task SaysWhatWasWrongWithARequestItCannotRead(string path, string? deep, string detail)
    {
        var request = deep is null ? Request("GET", path) : Request("GET", path, headers: ("x-deep", deep));

        using var response = await server.Client.SendAsync(request);
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(detail, problem.RootElement.GetProperty("detail").GetString());
    }

    [Theory]
    [InlineData("/echo/body", "{}", "The body cannot be read. Required properties are missing: 'name'.")]
    [InlineData("/echo/body", "{", "The body cannot be read.")]
    [InlineData("/echo/body", "{\"name\":5}", "The body cannot be read. The value at $.name cannot be read.")]
    public async Task SaysWhereABodyWentWrong(string path, string body, string detail)
    {
        using var response = await server.Client.SendAsync(Request("POST", path, body));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(detail, await Detail(response));
    }

    // The message of an exception of the service may hold anything, however it begins.
    [Fact]
    public async Task SendsNoMessageOfAServiceThatThrowsTheSameException()
    {
        server.Calls.Failure = new BadHttpRequestException(
            "The password is hunter2.", new JsonException("missing required properties: 'token'."));

        using var response = await server.Client.SendAsync(Request("GET", "/echo/query?text=a"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Null(await Detail(response));
    }

    // Nor that of a middleware of the host, which runs before the request is bound.
    [Theory]
    [InlineData("Failed to bind parameter \"internal-secret\" x")]
    [InlineData("The password is hunter2.")]
    public async Task SendsNoMessageOfAMiddlewareThatThrowsTheSameException(string message)
    {
        using var response = await server.Client.SendAsync(
            Request("GET", "/echo/query?text=a", headers: ("x-throw", message)));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Null(await Detail(response));
    }

    private static async Task<string?> Detail(HttpResponseMessage response)
    {
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return problem.RootElement.TryGetProperty("detail", out var detail) ? detail.GetString() : null;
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

    [Theory]
    [InlineData("/echo/label.7", """{"id":7}""")]
    [InlineData("/echo/label-list.a,b", """{"ids":["a","b"]}""")]
    [InlineData("/echo/label-exploded.1.2.3", """{"ids":[1,2,3]}""")]
    [InlineData("/echo/label-piped.1.2.3", """{"ids":[1,2,3]}""")]
    [InlineData("/echo/matrix;id=7", """{"id":7}""")]
    [InlineData("/echo/matrix-list;ids=a,b", """{"ids":["a","b"]}""")]
    [InlineData("/echo/matrix-list;IDS=a,b", """{"ids":["a","b"]}""")]
    [InlineData("/echo/matrix-exploded;ids=1;ids=2", """{"ids":[1,2]}""")]
    [InlineData("/echo/matrix-exploded;ids=1;IDS=2", """{"ids":[1,2]}""")]
    public Task BindsLabelsAndMatrices(string path, string expected) =>
        Receives(Request("GET", path), expected);

    [Theory]
    [InlineData("/echo/label.x")]
    [InlineData("/echo/label-exploded.1,2")]
    [InlineData("/echo/matrix-exploded;ids=1;ids=x")]
    public Task RefusesBadLabelsAndMatrices(string path) => Refuses(Request("GET", path));

    // Without explode a matrix list is written with commas, so a repeated name is part of one item.
    [Fact]
    public Task DoesNotSplitAMatrixListWithoutExplodeAtItsName() => Receives(
        Request("GET", "/echo/matrix-list;ids=a;ids=b"), """{"ids":["a;ids=b"]}""");

    [Theory]
    [InlineData("/echo/label")]
    [InlineData("/echo/matrix;other=7")]
    public async Task DoesNotRouteALabelOrMatrixWithoutItsValue(string path)
    {
        var (status, received) = await Send(Request("GET", path));

        Assert.Equal(HttpStatusCode.NotFound, status);
        Assert.Null(received);
    }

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

    // Both styles read the text of a value alike.
    [Theory]
    [InlineData("/echo/query?text=a&text=b", """{"text":"a,b"}""")]
    [InlineData("/echo/query?text=%20&count=%205%20", """{"text":" ","count":5}""")]
    [InlineData("/echo/query?text=a&flag=TRUE&sku=", """{"flag":true,"sku":""}""")]
    [InlineData("/echo/lists?joined=&numbers=1", """{"joined":[],"numbers":[1]}""")]
    public Task ReadsTheTextOfAValue(string path, string expected) =>
        Receives(Request("GET", path), expected);

    [Theory]
    [InlineData("/echo/query?text=a&count=")]
    [InlineData("/echo/query?text=a&count=1&count=2")]
    [InlineData("/echo/query?text=a&flag=")]
    [InlineData("/echo/query?text=a&flag=1")]
    [InlineData("/echo/query?text=a&price=1e3")]
    [InlineData("/echo/query?text=a&page-size=")]
    [InlineData("/echo/defaults?limit=")]
    [InlineData("/echo/lists?numbers=1&numbers=")]
    [InlineData("/echo/rest/")]
    public Task RefusesTextThatIsNotTheValue(string path) => Refuses(Request("GET", path));

    [Fact]
    public Task SuppliesDefaults() => Receives(
        Request("GET", "/echo/defaults"),
        """
        {"limit":20,"name":"all","color":"dark-blue","since":"2020-01-02","deep":true,"theme":"light","large":9007199254740993}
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

    [Theory]
    [InlineData("needed=red,dark-blue")]
    [InlineData("needed=red; color=red,dark-blue")]
    [InlineData("needed=red; color=red, dark-blue")]
    [InlineData("needed=red; color=red,")]
    [InlineData("needed=red; color=\"red,dark-blue\"")]
    [InlineData("needed=red; color=red%2Cdark-blue")]
    [InlineData("needed=red; Color=red,dark-blue")]
    [InlineData("needed=red; color=red; color=red,dark-blue")]
    [InlineData("needed=red; fallback=red,dark-blue")]
    [InlineData("needed=red; level=1,2")]
    [InlineData("needed=red; shade=light,dark")]
    public Task RefusesACookieListingEnumNames(string cookies) =>
        Refuses(Request("GET", "/echo/enum-cookies", headers: [("Cookie", cookies)]));

    [Theory]
    [InlineData(
        "needed=red; color=dark-blue; fallback=dark-blue; level=2; shade=dark",
        """{"needed":"red","color":"dark-blue","fallback":"dark-blue","level":2,"shade":"dark"}""")]
    // A comma in a cookie the operation does not take is no concern of it.
    [InlineData(
        "needed=dark-blue; other=a,b",
        """{"needed":"dark-blue","color":null,"fallback":"red","level":null,"shade":null}""")]
    public Task BindsEnumCookies(string cookies, string expected) => Receives(
        Request("GET", "/echo/enum-cookies", headers: [("Cookie", cookies)]), expected);

    // ASP.NET Core leaves such a cookie out, so it would otherwise count as not sent.
    [Theory]
    [InlineData("session=a,b")]
    [InlineData("session=s; visits=1,2")]
    [InlineData("session=s; Visits=1,2")]
    [InlineData("session=\"a,b\"")]
    public Task RefusesAnyCookieHoldingABareComma(string cookies) =>
        Refuses(Request("GET", "/echo/headers", headers: [("x-name", "n"), ("Cookie", cookies)]));

    [Fact]
    public Task ReadsACommaSentEncoded() => Receives(
        Request("GET", "/echo/headers", headers: [("x-name", "n"), ("Cookie", "session=a%2Cb; other=c,d")]),
        """{"session":"a,b","visits":null}""");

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

    private const string Xml = "application/xml";

    private const string Form = "application/x-www-form-urlencoded";

    private const string Order = """
        {"code":" 007 ","count":3,"paid":true,"price":1.50,"at":"2024-05-06T07:08:09Z",
         "wait":90,"big":"9","color":"dark-blue","level":2,"tags":["a","b"],"numbers":[4],
         "part":{"id":1,"label":"x"},"parts":[{"id":2}],"extras":{"n":5},
         "pet":{"lives":9},"note":"hi"}
        """;

    [Theory]
    [InlineData("application/json", """
        {"code":" 007 ","count":3,"paid":true,"price":1.50,"at":"2024-05-06T07:08:09Z",
         "wait":90,"big":"9","color":"dark-blue","level":2,"tags":["a","b"],"numbers":[4],
         "part":{"id":1,"label":"x"},"parts":[{"id":2}],"extras":{"n":5},
         "pet":{"lives":9,"kind":"cat"},"note":"hi"}
        """)]
    [InlineData(Xml, """
        <?xml version="1.0"?>
        <order>
          <code> 007 </code><count> 3 </count><paid>true</paid><price>1.50</price>
          <at>2024-05-06T07:08:09Z</at><wait>90</wait><big>9</big><color>dark-blue</color>
          <level>2</level><tags>a</tags><tags>b</tags><numbers>4</numbers>
          <part><id>1</id><label>x</label></part><parts><id>2</id></parts>
          <extras><n>5</n></extras><pet><lives>9</lives><kind>cat</kind></pet><note>hi</note>
          <unknown>ignored</unknown>
        </order>
        """)]
    [InlineData(Form, "code=+007+&count=3&paid=true&price=1.50&at=2024-05-06T07%3A08%3A09Z"
        + "&wait=90&big=9&color=dark-blue&level=2&tags=a&tags=b&numbers=4"
        + "&part=%7B%22id%22%3A1%2C%22label%22%3A%22x%22%7D&parts=%7B%22id%22%3A2%7D"
        + "&extras=%7B%22n%22%3A5%7D&pet=%7B%22lives%22%3A9%2C%22kind%22%3A%22cat%22%7D"
        + "&note=hi&unknown=ignored")]
    public async Task ReadsTheSameValuesFromEveryFormat(string type, string body)
    {
        var (status, received) = await Send(Request("POST", "/echo/order", body, type));

        Assert.Equal(HttpStatusCode.NotImplemented, status);
        using var found = JsonDocument.Parse(received!);
        // The service is told the media type that was sent.
        Assert.Contains(type.Split('/')[1], found.RootElement.GetProperty("contentType").GetRawText());
        using var wanted = JsonDocument.Parse(Order);
        var order = found.RootElement.GetProperty("order");
        foreach (var property in wanted.RootElement.EnumerateObject())
        {
            var value = order.EnumerateObject().Single(
                p => p.Name.Equals(property.Name, StringComparison.OrdinalIgnoreCase)).Value;
            // A derived model is written by the test's own serializer as its base.
            Assert.True(
                property.Name is "pet" || JsonElement.DeepEquals(property.Value, value),
                $"{property.Name}: expected {property.Value.GetRawText()}, got {value.GetRawText()}");
        }
    }

    [Theory]
    [InlineData(Xml, "<o><code>c</code><count>1</count><paid>false</paid></o>")]
    [InlineData(Form, "code=c&count=1&paid=false")]
    public Task ReadsARequiredListThatIsNotSentAsEmpty(string type, string body) =>
        Receives(
            Request("POST", "/echo/order", body, type),
            """{"order":{"code":"c","count":1,"paid":false,"tags":[]}}""");

    [Theory]
    [InlineData(Xml, "<o><code>c</code><count>many</count><paid>false</paid></o>")]
    [InlineData(Xml, "<o><code>c</code><count>1</count><paid>yes</paid></o>")]
    [InlineData(Xml, "<o><code>c</code><count>1</count></o>")]
    [InlineData(Xml, "<o><code>c</code><count>1</count><count>2</count><paid>true</paid></o>")]
    [InlineData(Xml, "<o><code>c</code><count>1</count><paid>true</paid><note>x</note></o>")]
    [InlineData(Xml, "<o><code>c</code><count>1</count><paid>true</paid><part>text</part></o>")]
    [InlineData(Xml, "<o><code><b/></code><count>1</count><paid>true</paid></o>")]
    [InlineData(Xml, "<o>")]
    [InlineData(Xml, "<!DOCTYPE o [<!ENTITY e \"x\">]><o><code>&e;</code><count>1</count><paid>true</paid></o>")]
    [InlineData(Xml, "")]
    [InlineData(Form, "")]
    [InlineData(Form, "code=c&count=&paid=false")]
    [InlineData(Form, "code=c&count=1&count=2&paid=false")]
    [InlineData(Form, "code=c&count=1&paid=false&part=%7B")]
    [InlineData(Form, "code=c&count=1&paid=false&note=x")]
    public Task RefusesABadFormOrXmlBody(string type, string body) =>
        Refuses(Request("POST", "/echo/order", body, type));

    private static string Nested(string name, int levels) =>
        string.Concat(Enumerable.Repeat($"<{name}>", levels))
        + string.Concat(Enumerable.Repeat($"</{name}>", levels));

    // A recursive model, so that every level would be read. The deepest would end the process.
    [Theory]
    [InlineData(65)]
    [InlineData(200_000)]
    public Task RefusesXmlNestedTooDeeply(int levels) => Refuses(
        Request("POST", "/echo/node", $"<node>{Nested("next", levels)}</node>", Xml));

    [Fact]
    public Task ReadsXmlNamedAndLaidOutByItsDecorators() => Receives(
        Request(
            "POST",
            "/echo/shelf",
            """
            <XmlShelf shelf-id="4">
              <Label>fiction</Label>
              free text
              <AllBooks><XmlBook><title>Emma</title></XmlBook><XmlBook><title>Dune</title></XmlBook></AllBooks>
              <tags>a</tags><tags>b</tags>
              <empty />
            </XmlShelf>
            """,
            Xml),
        """
        {"shelf":{"id":4,"label":"fiction","note":"free text","books":[{"title":"Emma"},{"title":"Dune"}],"tags":["a","b"],"empty":[]}}
        """);

    [Fact]
    public async Task ReadsXmlNestedAsDeeplyAsAllowed()
    {
        var (status, _) = await Send(
            Request("POST", "/echo/node", $"<node>{Nested("next", 60)}</node>", Xml));

        Assert.Equal(HttpStatusCode.NotImplemented, status);
    }

    [Fact]
    public async Task RefusesXmlTooLarge()
    {
        var body = $"<node><name>{new string('a', 5 * 1024 * 1024)}</name></node>";
        var (status, received) = await Send(Request("POST", "/echo/node", body, Xml));

        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, status);
        Assert.Null(received);
    }

    [Fact]
    public Task ReadsAnythingWhereTheSpecSaysUnknown() => Receives(
        Request("POST", "/echo/node", "<node><extra><a>1</a><b>x</b><b>y</b></extra></node>", Xml),
        """{"node":{"extra":{"a":"1","b":["x","y"]}}}""");

    [Fact]
    public async Task ReadsXmlInTheCharacterSetNamed()
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/echo/node")
        {
            Content = new StringContent("<node><name>café</name></node>", Encoding.Latin1, Xml),
        };

        await Receives(request, """{"node":{"name":"café"}}""");
    }

    // The property only the derived model has is read as a number.
    [Theory]
    [InlineData(Xml, "<pet><lives>9</lives><kind>cat</kind></pet>")]
    [InlineData(Form, "lives=9&kind=cat")]
    public async Task ReadsADerivedModel(string type, string body)
    {
        var (status, received) = await Send(Request("POST", "/echo/pet", body, type));

        Assert.Equal(HttpStatusCode.NotImplemented, status);
        Assert.NotNull(received);
    }

    [Fact]
    public Task ReadsAnXmlListAsTheWholeBody() => Receives(
        Request("POST", "/echo/order-list", "<parts><part><id>1</id></part><part><id>2</id></part></parts>", Xml),
        """{"parts":[{"id":1},{"id":2}]}""");

    [Theory]
    [InlineData("id=4", """{"part":{"id":4}}""")]
    [InlineData("", """{"part":null}""")]
    public Task ReadsAFormThatMayBeLeftOut(string body, string expected) =>
        Receives(Request("POST", "/echo/order-form", body, Form), expected);

    [Theory]
    [InlineData("/echo/order-form", "{}", "application/json")]
    [InlineData("/echo/order-list", "[]", "application/json")]
    [InlineData("/echo/order", "code=c", "text/plain")]
    public async Task RefusesAnUndeclaredContentType(string path, string body, string type)
    {
        var (status, _) = await Send(Request("POST", path, body, type));

        Assert.Equal(HttpStatusCode.UnsupportedMediaType, status);
    }
}

