using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Binding.Requests;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Binding.Tests;

/// <summary>
/// Requests that a page of another site makes a browser send. Both styles are tested with these
/// (see compile-samples). The recorder answers 501 to a request that reaches it.
/// </summary>
public class CrossSiteTests
{
    private const string Form = "application/x-www-form-urlencoded";

    private const string Other = "https://other.example.com";

    private const string Listed = "https://app.example.com";

    private sealed record Answer(
        int Status, string Type, string Body, bool Received, string? AllowedOrigin);

    /// <summary>
    /// Sends a request with headers to a host of its own. "{own}" in a header is the host's
    /// origin, and "{port}" its port.
    /// </summary>
    private static async Task<Answer> Ask(
        (string Name, string Value)[] headers,
        string path = "/echo/order-form",
        string body = "id=4",
        string? type = Form,
        string method = "POST",
        Action<WebApplicationBuilder>? configure = null,
        bool cors = false)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        configure?.Invoke(builder);
        builder.Services.AddBindingApi();
        if (cors)
        {
            builder.Services.AddCors(options => options.AddDefaultPolicy(
                policy => policy.WithOrigins(Other).AllowAnyHeader().AllowAnyMethod()));
        }

        var calls = new Calls();
        var echo = DispatchProxy.Create<IEchoService, Recorder>();
        ((Recorder)(object)echo).Calls = calls;
        builder.Services.AddSingleton(echo);
        await using var app = builder.Build();
        if (cors)
        {
            app.UseCors();
        }

        app.UseBindingApi();
        app.MapBindingApi();
        await app.StartAsync();
        var address = new Uri(app.Urls.First());
        using var client = new HttpClient { BaseAddress = address };
        using var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (method != "OPTIONS")
        {
            request.Content = new StringContent(body, Encoding.UTF8, type ?? "text/plain");
            if (type is null)
            {
                request.Content.Headers.ContentType = null;
            }
        }

        foreach (var (name, value) in headers)
        {
            var sent = value
                .Replace("{own}", $"http://127.0.0.1:{address.Port}")
                .Replace("{port}", $"{address.Port}");
            if (name == "Host")
            {
                request.Headers.Host = sent;
            }
            else
            {
                Assert.True(request.Headers.TryAddWithoutValidation(name, sent));
            }
        }

        using var response = await client.SendAsync(request);
        return new Answer(
            (int)response.StatusCode,
            response.Content.Headers.ContentType?.MediaType ?? "",
            await response.Content.ReadAsStringAsync(),
            calls.Last is not null,
            response.Headers.TryGetValues("Access-Control-Allow-Origin", out var allowed)
                ? string.Join(",", allowed)
                : null);
    }

    private static (string, string)[] From(string? origin, string? site = null)
    {
        var headers = new List<(string, string)>();
        if (origin is not null)
        {
            headers.Add(("Origin", origin));
        }

        if (site is not null)
        {
            headers.Add(("Sec-Fetch-Site", site));
        }

        return [.. headers];
    }

    // A page of another site can have these sent without the browser asking first.
    [Theory]
    [InlineData("/echo/text", "text/plain")]
    [InlineData("/echo/bytes", "application/octet-stream")]
    // Read by hand, so taken without a content type.
    [InlineData("/echo/raw", null)]
    // The body may be left out.
    [InlineData("/echo/maybe", "application/json")]
    public async Task RefusesAnotherSiteARequestWithAnyCookie(string path, string? type)
    {
        var body = "{\"name\":\"w\"}";
        var cookie = ("Cookie", "host-session=1");

        var refused = await Ask([cookie, .. From(Other, "cross-site")], path, body, type);
        var own = await Ask([cookie, .. From("{own}", "same-origin")], path, body, type);
        var without = await Ask(From(Other, "cross-site"), path, body, type);
        var listed = await Ask(
            [cookie, .. From(Listed, "cross-site")], path, body, type,
            configure: builder => builder.Configuration["CrossSiteRequests:AllowedOrigins:0"] = Listed);

        Assert.Equal(403, refused.Status);
        Assert.False(refused.Received);
        Assert.Equal((501, true), (own.Status, own.Received));
        Assert.Equal((501, true), (without.Status, without.Received));
        Assert.Equal((501, true), (listed.Status, listed.Received));
    }

    // What a page sends without asking: no body and no content type.
    [Theory]
    [InlineData("/echo/nullable", 403)]
    // A required body is refused without one, so the browser asks before sending it.
    [InlineData("/echo/body", 400)]
    [InlineData("/echo/anything", 400)]
    public async Task LetsNoEmptyRequestOfAnotherSiteReachTheService(string path, int status)
    {
        var answer = await Ask(
            [("Cookie", "host-session=1"), .. From(Other, "cross-site")], path, "", type: null);

        Assert.Equal((status, false), (answer.Status, answer.Received));
    }

    // An XML model is not judged, as it is refused without its content type.
    [Fact]
    public async Task RefusesAnXmlModelSentWithoutItsContentType()
    {
        var answer = await Ask(
            [("Cookie", "host-session=1"), .. From(Other, "cross-site")],
            "/echo/order-list", "<Part><id>1</id></Part>", type: null);

        Assert.Equal((415, false), (answer.Status, answer.Received));
    }

    // Another site has to ask before it sends JSON that must be there, or any other verb.
    [Theory]
    [InlineData("POST", "/echo/body")]
    [InlineData("DELETE", "/echo/delete")]
    public async Task LeavesOtherOperationsToTheBrowser(string method, string path)
    {
        var answer = await Ask(
            [("Cookie", "host-session=1"), .. From(Other, "cross-site")],
            path, "{\"name\":\"w\"}", "application/json", method);

        Assert.Equal((501, true), (answer.Status, answer.Received));
    }

    [Theory]
    // A client that is not a browser.
    [InlineData(null, null)]
    // What the browser says of the request.
    [InlineData(null, "same-origin")]
    [InlineData(null, "none")]
    [InlineData("{own}", "same-origin")]
    // A proxy may change what the server sees of itself, but not what the browser says.
    [InlineData(Other, "same-origin")]
    [InlineData("null", "same-origin")]
    // Without it, the origin is compared with the host. A proxy may end HTTPS.
    [InlineData("{own}", null)]
    [InlineData("https://127.0.0.1:{port}", null)]
    public async Task AcceptsARequestOfItsOwnOrigin(string? origin, string? site)
    {
        var answer = await Ask(From(origin, site));

        Assert.Equal(501, answer.Status);
        Assert.True(answer.Received);
    }

    [Theory]
    [InlineData(Other, "cross-site")]
    [InlineData(null, "cross-site")]
    [InlineData(Other, "same-site")]
    [InlineData("{own}", "cross-site")]
    [InlineData(null, "something-new")]
    [InlineData(Other, null)]
    [InlineData("null", null)]
    [InlineData("nonsense", null)]
    [InlineData("http://127.0.0.1:1", null)]
    [InlineData("http://localhost:{port}", null)]
    [InlineData("ftp://127.0.0.1:{port}", null)]
    public async Task RefusesARequestOfAnotherOrigin(string? origin, string? site)
    {
        var answer = await Ask(From(origin, site));

        Assert.Equal(403, answer.Status);
        Assert.False(answer.Received);
        Assert.Equal("application/problem+json", answer.Type);
        using var problem = JsonDocument.Parse(answer.Body);
        Assert.Equal(403, problem.RootElement.GetProperty("status").GetInt32());
        Assert.Equal("Forbidden", problem.RootElement.GetProperty("title").GetString());
        // A refused request is told no more.
        Assert.False(problem.RootElement.TryGetProperty("detail", out _));
    }

    [Theory]
    [InlineData("text/plain")]
    [InlineData("text/html")]
    [InlineData("application/xml")]
    public async Task RefusesWithAProblemWhateverIsAccepted(string accept)
    {
        var answer = await Ask([.. From(Other, "cross-site"), ("Accept", accept)]);

        Assert.Equal((403, "application/problem+json"), (answer.Status, answer.Type));
        using var problem = JsonDocument.Parse(answer.Body);
        Assert.Equal("Forbidden", problem.RootElement.GetProperty("title").GetString());
        // As any problem the generated writer or ASP.NET Core's writes.
        Assert.True(problem.RootElement.TryGetProperty("traceId", out _));
    }

    [Theory]
    [InlineData("api.example.com", "https://api.example.com", 501)]
    [InlineData("api.example.com", "http://API.example.com", 501)]
    [InlineData("api.example.com:443", "https://api.example.com", 501)]
    [InlineData("api.example.com:8443", "https://api.example.com:8443", 501)]
    [InlineData("api.example.com", "https://api.example.com:8443", 403)]
    [InlineData("api.example.com:8443", "https://api.example.com", 403)]
    [InlineData("internal:8080", "https://api.example.com", 403)]
    public async Task ComparesTheOriginWithTheHost(string host, string origin, int status) =>
        Assert.Equal(status, (await Ask([("Host", host), ("Origin", origin)])).Status);

    [Fact]
    public async Task RefusesBeforeTheBodyIsRead()
    {
        var answer = await Ask(From(Other, "cross-site"), "/echo/order", "code=c&part=%7B");

        Assert.Equal(403, answer.Status);
    }

    // A browser may send an operation that takes a form its other content types too.
    [Theory]
    [InlineData("application/xml", "<o><code>c</code><count>1</count><paid>false</paid></o>")]
    [InlineData("application/json", """{"code":"c","count":1,"paid":false,"tags":[]}""")]
    public async Task RefusesEveryFormatOfAnOperationThatTakesAForm(string type, string body) =>
        Assert.Equal(
            403,
            (await Ask(From(Other, "cross-site"), "/echo/order", body, type)).Status);

    [Fact]
    public async Task AcceptsAnyOriginWhereNoFormIsTaken()
    {
        var answer = await Ask(
            From(Other, "cross-site"), "/echo/base64url", "\"-_8\"", "application/json");

        Assert.Equal(501, answer.Status);
    }

    [Theory]
    [InlineData(Listed, "cross-site", 501)]
    [InlineData(Listed, "same-site", 501)]
    [InlineData(Listed, null, 501)]
    [InlineData("HTTPS://APP.EXAMPLE.COM", "cross-site", 501)]
    [InlineData(Other, "cross-site", 403)]
    [InlineData("https://app.example.com.evil.example", "cross-site", 403)]
    [InlineData("http://app.example.com", "cross-site", 403)]
    [InlineData("null", "cross-site", 403)]
    public async Task AcceptsTheOriginsOfConfiguration(string origin, string? site, int status)
    {
        var answer = await Ask(From(origin, site), configure: builder =>
            builder.Configuration["CrossSiteRequests:AllowedOrigins:0"] = Listed + "/");

        Assert.Equal(status, answer.Status);
    }

    // An entry is read as the origin a browser would send.
    [Theory]
    [InlineData("https://app.example.com:443", "https://app.example.com")]
    [InlineData("http://app.example.com:80/", "http://app.example.com")]
    [InlineData("HTTPS://App.Example.com", "https://app.example.com")]
    [InlineData("https://app.example.com:8443", "https://app.example.com:8443")]
    [InlineData("https://b\u00fccher.example", "https://xn--bcher-kva.example")]
    [InlineData("http://[0:0:0:0:0:0:0:1]:3000", "http://[::1]:3000")]
    [InlineData("capacitor://localhost", "capacitor://localhost")]
    public async Task ReadsAListedOriginAsABrowserWritesIt(string listed, string origin)
    {
        var answer = await Ask(From(origin, "cross-site"), configure: builder =>
            builder.Configuration["CrossSiteRequests:AllowedOrigins:0"] = listed);

        Assert.Equal(501, answer.Status);
    }

    [Theory]
    [InlineData("null")]
    [InlineData("*")]
    [InlineData("app.example.com")]
    [InlineData("//app.example.com")]
    [InlineData("https://")]
    [InlineData("https://*.example.com")]
    [InlineData("https://app.example.com/path")]
    [InlineData("https://app.example.com//")]
    [InlineData("https://app.example.com?query")]
    [InlineData("https://app.example.com#part")]
    [InlineData("https://user@app.example.com")]
    [InlineData("https://app.example.com:port")]
    [InlineData("https://app.example.com, https://other.example.com")]
    [InlineData("file:///page")]
    public async Task DoesNotStartWithAnEntryThatIsNoOrigin(string listed)
    {
        var thrown = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Ask(From(null), configure: builder =>
                builder.Configuration["CrossSiteRequests:AllowedOrigins:0"] = listed));

        Assert.Contains("CrossSiteRequests:AllowedOrigins", thrown.Message);
        Assert.Contains($"\"{listed}\"", thrown.Message);
    }

    [Fact]
    public async Task DoesNotStartWithAnEmptyEntryAddedInCode()
    {
        var thrown = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Ask(From(null), configure: builder =>
                builder.Services.Configure<CrossSiteRequestOptions>(
                    options => options.AllowedOrigins.Add(null!))));

        Assert.Contains("an empty entry", thrown.Message);
    }

    [Fact]
    public async Task DoesNotStartWithTextInPlaceOfAList()
    {
        var thrown = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Ask(From(null), configure: builder =>
                builder.Configuration["CrossSiteRequests:AllowedOrigins"] = Listed));

        Assert.Contains("in place of a list", thrown.Message);
    }

    [Fact]
    public async Task TakesNoListAsAnEmptyOne()
    {
        var answer = await Ask(From(Listed, "cross-site"), configure: builder =>
            builder.Services.Configure<CrossSiteRequestOptions>(
                options => options.AllowedOrigins = null!));

        Assert.Equal(403, answer.Status);
    }

    [Fact]
    public async Task AcceptsTheOriginsAddedInCode()
    {
        var answer = await Ask(From(Listed, "cross-site"), configure: builder =>
            builder.Services.Configure<CrossSiteRequestOptions>(
                options => options.AllowedOrigins.Add(Listed)));

        Assert.Equal(501, answer.Status);
    }

    [Fact]
    public async Task CanBeTurnedOff()
    {
        var answer = await Ask(From(Other, "cross-site"), configure: builder =>
            builder.Configuration["CrossSiteRequests:Enabled"] = "false");

        Assert.Equal(501, answer.Status);
    }

    // CORS lets a page read an answer. It does not say who may send a request.
    [Fact]
    public async Task RefusesAnOriginThatOnlyCorsAllows()
    {
        var answer = await Ask(From(Other, "cross-site"), cors: true);

        Assert.Equal(403, answer.Status);
        // The page can read why it was refused.
        Assert.Equal(Other, answer.AllowedOrigin);
    }

    [Fact]
    public async Task LeavesAPreflightToCors()
    {
        var answer = await Ask(
            [("Origin", Other), ("Sec-Fetch-Site", "cross-site"), ("Access-Control-Request-Method", "POST")],
            method: "OPTIONS",
            cors: true);

        Assert.Equal((int)HttpStatusCode.NoContent, answer.Status);
        Assert.Equal(Other, answer.AllowedOrigin);
    }
}
