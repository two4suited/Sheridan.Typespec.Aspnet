using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
#if CONTROLLERS
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
#endif
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Validation;
using Xunit;

namespace Validation_Sample.Tests;

/// <summary>A service that counts its calls, and implements nothing.</summary>
public class Counter : DispatchProxy
{
    public static int Calls;

    protected override object? Invoke(MethodInfo? method, object?[]? args)
    {
        Calls++;
        throw new NotImplementedException();
    }
}

public class Server : IAsyncLifetime
{
    private WebApplication? app;

    public HttpClient Client { get; private set; } = new();

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddValidationSampleApi();
        Change(builder.Services);
        foreach (var type in typeof(IThingsService).Assembly.GetTypes()
            .Where(type => type.IsInterface && type.Name.EndsWith("Service") && type.Name != nameof(IRequestContext)))
        {
            var proxy = DispatchProxy.Create(type, typeof(Counter));
            builder.Services.AddSingleton(type, proxy);
        }

        app = builder.Build();
        app.UseValidationSampleApi();
        app.MapValidationSampleApi();
        await app.StartAsync();
        var address = app.Services.GetRequiredService<IServer>()
            .Features.Get<IServerAddressesFeature>()!.Addresses.First();
        Client = new HttpClient(new HttpClientHandler { UseCookies = false })
        {
            BaseAddress = new Uri(address),
        };
    }

    /// <summary>What a host adds of its own.</summary>
    protected virtual void Change(IServiceCollection services)
    {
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

#if CONTROLLERS
/// <summary>A host with MVC settings of its own, which Minimal APIs would not notice.</summary>
public sealed class ChangedServer : Server
{
    private sealed class AnswersEveryException : IExceptionFilter
    {
        public void OnException(ExceptionContext context) =>
            context.Result = new StatusCodeResult(500);
    }

    protected override void Change(IServiceCollection services) =>
        services.Configure<MvcOptions>(options =>
        {
            options.SuppressImplicitRequiredAttributeForNonNullableReferenceTypes = true;
            options.Filters.Add(new AnswersEveryException());
        });
}

public class ChangedHostTests(ChangedServer server) : IClassFixture<ChangedServer>
{
    [Theory]
    [InlineData("POST", "/things", "")]
    [InlineData("POST", "/things", "null")]
    [InlineData("POST", "/things", "[")]
    [InlineData("POST", "/things", "{}")]
    [InlineData("POST", "/things", """{"required":"r","code":"a"}""")]
    [InlineData("POST", "/list", "null")]
    [InlineData("GET", "/search/ab", null)]
    [InlineData("GET", "/search/ab?rate=x", null)]
    [InlineData("GET", "/search/ab?rate=0&tags=a,b,c", null)]
    [InlineData("POST", "/combined?tags=a,b", """{"required":"r","code":"a"}""")]
    public async Task RefusesABadRequestAllTheSame(string method, string path, string? body)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (body is not null)
        {
            request.Content = new StringContent(body, Encoding.UTF8, "application/json");
        }

        using var response = await server.Client.SendAsync(request);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }
}
#endif

/// <summary>A host that turns validation off, so that nothing runs before a handler.</summary>
public sealed class UnvalidatedServer : Server
{
    protected override void Change(IServiceCollection services) =>
        services.PostConfigure<ValidationOptions>(options => options.Resolvers.Clear());
}

// What a handler reads itself, it checks itself too.
[Collection("Calls")]
public class UnvalidatedHostTests(UnvalidatedServer server) : IClassFixture<UnvalidatedServer>
{
    [Fact]
    public async Task ChecksNoParameterThatIsBound()
    {
        using var response = await server.Client.GetAsync("/search/a?rate=0");

        // The service was reached, so validation is off.
        Assert.Equal(HttpStatusCode.NotImplemented, response.StatusCode);
    }

    [Theory]
    [InlineData("/count", "least=2", null, "least")]
    [InlineData("/annotate", null, "abcd", "note")]
    [InlineData("/annotate", "colors=a%2Cb", "abc", "colors")]
    public async Task StillRefusesABrokenCookieOrText(string path, string? cookie, string? text, string name)
    {
        var request = new HttpRequestMessage(text is null ? HttpMethod.Get : HttpMethod.Post, path);
        if (text is not null)
        {
            request.Content = new StringContent(text, Encoding.UTF8, "text/plain");
        }

        if (cookie is not null)
        {
            request.Headers.Add("Cookie", cookie);
        }

        var before = Counter.Calls;
        using var response = await server.Client.SendAsync(request);
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(name, Assert.Single(problem.RootElement.GetProperty("errors").EnumerateObject()).Name);
        Assert.Equal(before, Counter.Calls);
    }
}

#if !CONTROLLERS
public class DirectCallTests
{
    [Fact]
    public async Task AHandlerGivenNewChecksStillChecksWhatItReads()
    {
        var context = new DefaultHttpContext();
        context.Request.Headers.Cookie = "least=2";
        var service = DispatchProxy.Create<IValidationSampleService, Counter>();

        var thrown = await Assert.ThrowsAnyAsync<Exception>(() =>
            ValidationSampleEndpoints.CountAsync(
                new ValidationSampleEndpoints.CountChecks(), service, context, default));

        // The class is internal to the generated code, which answers it as a problem.
        Assert.Equal("RequestInvalidException", thrown.GetType().Name);
        Assert.Equal("The least field is out of range.", thrown.Message);
    }
}
#endif

// Together with the other class that counts calls to the services, not beside it.
[Collection("Calls")]
public class HttpTests(Server server) : IClassFixture<Server>
{
    private async Task Rejects(HttpRequestMessage request, string error)
    {
        var before = Counter.Calls;
        using var response = await server.Client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var problem = JsonDocument.Parse(text);
        var keys = problem.RootElement.GetProperty("errors").EnumerateObject().Select(p => p.Name);
        Assert.Contains(keys, key => key.Contains(error, StringComparison.OrdinalIgnoreCase));
        Assert.Equal(before, Counter.Calls);
    }

    private async Task Accepts(HttpRequestMessage request)
    {
        using var response = await server.Client.SendAsync(request);

        // The service was reached, and has no implementation.
        Assert.Equal(HttpStatusCode.NotImplemented, response.StatusCode);
    }

    private static HttpRequestMessage Post(string path, string json, string method = "POST") =>
        new(new HttpMethod(method), path)
        {
            Content = new StringContent(json, Encoding.UTF8,
                method == "PATCH" ? "application/merge-patch+json" : "application/json"),
        };

    [Theory]
    [InlineData("bogus")]
    [InlineData("utf-7")]
    [InlineData("\"utf-8\"")]
    public async Task RefusesJsonInACharsetThatCannotBeRead(string charset)
    {
        using var request = Post("/things", """{"required":"r"}""");
        request.Content!.Headers.ContentType!.CharSet = charset;
        using var response = await server.Client.SendAsync(request);

        Assert.Equal(HttpStatusCode.UnsupportedMediaType, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    [Theory]
    [InlineData("""{"required":"r","code":"a"}""", "code")]
    [InlineData("""{"required":null}""", "required")]
    [InlineData("""{"required":"r","count":11}""", "count")]
    [InlineData("""{"required":"r","tags":[]}""", "tags")]
    [InlineData("""{"required":"r","mail":"no"}""", "mail")]
    public Task RejectsABrokenProperty(string json, string error) =>
        Rejects(Post("/things", json), error);

    [Theory]
    [InlineData("""{"data":null,"address":"https://a.example"}""", "data")]
    [InlineData("""{"data":"AQ==","address":null}""", "address")]
    [InlineData("""{"data":"AQ==","address":"https://a.example","label":null}""", "label")]
    public Task RefusesNullWhereAValueIsNeverNull(string json, string error) =>
        Rejects(Post("/sent", json), error);

    // A property with a default may be left out.
    [Fact]
    public Task LetsAPropertyWithADefaultBeLeftOut() =>
        Accepts(Post("/sent", """{"data":"AQ==","address":"https://a.example"}"""));

    [Theory]
    [InlineData("""{"code":"a"}""", "code")]
    [InlineData("""{"count":0}""", "count")]
    public Task RejectsABrokenPatch(string json, string error) =>
        Rejects(Post("/things", json, "PATCH"), error);

    [Theory]
    [InlineData("""{"one":{"name":null}}""", "name")]
    [InlineData("""{"many":[{"name":null}]}""", "name")]
    [InlineData("""{"deep":{"next":{"letter":"ab"}}}""", "letter")]
    public Task RejectsABrokenNestedModel(string json, string error) =>
        Rejects(Post("/nested", json), error);

    [Fact]
    public Task RejectsABrokenModelInABodyList() =>
        Rejects(Post("/list", """[{"letter":"ab"}]"""), "letter");

    [Fact]
    public Task RejectsABrokenDerivedModel() =>
        Rejects(Post("/pets", """{"kind":"cat","lives":10}"""), "lives");

    [Theory]
    [InlineData("""{"kind":"parrot","breed":"macaw","wingspan":0}""", "wingspan")]
    [InlineData(
        """{"kind":"sparrow","friend":{"kind":"parrot","breed":"macaw","wingspan":0}}""", "wingspan")]
    public Task RejectsABrokenModelOfNestedDiscriminators(string json, string error) =>
        Rejects(Post("/birds", json), error);

    [Fact]
    public Task AcceptsAModelOfNestedDiscriminators() =>
        Accepts(Post("/birds", """{"kind":"parrot","breed":"macaw","wingspan":2}"""));

    [Theory]
    [InlineData("/old", """{"name":"abc"}""", "name")]
    [InlineData("/batch", """[{},{}]""", "levels")]
    public Task RejectsABrokenBody(string path, string json, string error) =>
        Rejects(Post(path, json), error);

    [Fact]
    public Task RejectsBrokenText() => Rejects(
        new HttpRequestMessage(HttpMethod.Post, "/note")
        {
            Content = new StringContent("abcd", Encoding.UTF8, "text/plain"),
        },
        "note");

    [Fact]
    public Task AcceptsADeeplyNestedBody()
    {
        var json = string.Concat(Enumerable.Repeat("""{"next":""", 40)) + "{}" + new string('}', 40);

        return Accepts(Post("/nested", $$"""{"deep":{{json}}}"""));
    }

    private static string Malformed(string detail) =>
        $$"""{"type":"https://tools.ietf.org/html/rfc9110#section-15.5.1","title":"Bad Request","status":400,"detail":"{{JsonEncodedText.Encode(detail)}}"}""";

    private const string Unreadable = "The body cannot be read.";

    private const string Unsupported =
        """{"type":"https://tools.ietf.org/html/rfc9110#section-15.5.16","title":"Unsupported Media Type","status":415}""";

    private static string Errors(string errors) =>
        """{"type":"https://tools.ietf.org/html/rfc9110#section-15.5.1","title":"One or more validation errors occurred.","status":400,"errors":"""
        + errors + "}";

    public static TheoryData<string, string, string?, string?, int, string> BadRequests => new()
    {
        { "POST", "/things", "{}", "application/json", 400, Malformed($"{Unreadable} Required properties are missing: 'required'.") },
        { "POST", "/things", """{"required":5}""", "application/json", 400, Malformed($"{Unreadable} The value at $.required cannot be read.") },
        { "POST", "/things", "{", "application/json", 400, Malformed(Unreadable) },
        { "POST", "/things", "null", "application/json", 400, Malformed("A body is required.") },
        { "POST", "/things", "", "application/json", 400, Malformed("A body is required.") },
        { "POST", "/things", "", null, 400, Malformed("A body is required.") },
        { "POST", "/things", "{}", null, 415, Unsupported },
        { "POST", "/things", "{}", "text/plain", 415, Unsupported },
        { "POST", "/pets", "{}", "application/json", 400, Malformed(Unreadable) },
        { "POST", "/pets", """{"kind":"dog"}""", "application/json", 400, Malformed(Unreadable) },
        { "GET", "/search/ab", null, null, 400, Malformed("The value \"rate\" is required.") },
        { "GET", "/search/a?rate=x", null, null, 400, Malformed("The value \"rate\" is not valid.") },
        {
            "POST", "/list", """[{"letter":"a"},{"letter":"ab"}]""", "application/json", 400,
            Errors("""{"levels[1].Letter":["The Letter field has the wrong length."]}""")
        },
        {
            "POST", "/batch", """[{"letter":"ab"},{}]""", "application/json", 400,
            Errors("""{"levels":["The levels field has the wrong number of items."],"levels[0].Letter":["The Letter field has the wrong length."]}""")
        },
        {
            // ASP.NET Core does not look inside a dictionary, so its models are checked as a whole.
            "POST", "/nested", """{"one":{"name":null},"named":{"k":{"name":null}}}""", "application/json", 400,
            Errors("""{"One.Name":["The Name field is required."],"Named":["The Name field is required. At: Named[k].Name."]}""")
        },
        {
            "POST", "/note", "abcd", "text/plain", 400,
            Errors("""{"note":["The note field has the wrong length."]}""")
        },
    };

    /// <summary>Both styles answer a bad request with the same status and problem.</summary>
    [Theory]
    [MemberData(nameof(BadRequests))]
    public async Task AnswersABadRequestAlikeInBothStyles(
        string method, string path, string? body, string? type, int status, string expected)
    {
        // Whatever the sender says it accepts.
        foreach (var accept in new string?[] { null, "text/plain", "text/html", "application/xml" })
        {
            var request = new HttpRequestMessage(new HttpMethod(method), path);
            if (body is not null)
            {
                request.Content = new ByteArrayContent(Encoding.UTF8.GetBytes(body));
                if (type is not null)
                {
                    request.Content.Headers.ContentType = new(type);
                }
            }

            if (accept is not null)
            {
                request.Headers.Add("Accept", accept);
            }

            using var response = await server.Client.SendAsync(request);

            Assert.Equal(status, (int)response.StatusCode);
            // Routing refuses a content type before any endpoint, as text if JSON is not accepted.
            if (status == 415 && type is not null && accept is not null)
            {
                Assert.Equal("text/plain", response.Content.Headers.ContentType?.MediaType);
                continue;
            }

            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.ToString());
            var found = JsonNode.Parse(await response.Content.ReadAsStringAsync())!.AsObject();
            found.Remove("traceId");
            Assert.True(JsonNode.DeepEquals(JsonNode.Parse(expected), found), found.ToJsonString());
        }
    }

    // Errors are JSON whatever the sender says it accepts.
    [Theory]
    [InlineData(null, "application/problem+json")]
    [InlineData("application/json", "application/problem+json")]
    [InlineData("text/plain", "application/problem+json")]
    public async Task WritesABrokenCookieAsAProblem(string? accept, string type)
    {
        var request = Search("/count", ("Cookie", "least=2"));
        if (accept is not null)
        {
            request.Headers.Add("Accept", accept);
        }

        using var response = await server.Client.SendAsync(request);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(type, response.Content.Headers.ContentType?.MediaType);
    }

    // So is what breaks a single parameter, which ASP.NET Core's validation refuses.
    [Theory]
    [InlineData(null, "application/problem+json")]
    [InlineData("text/plain", "application/problem+json")]
    public async Task WritesABrokenParameterAsAProblem(string? accept, string type)
    {
        var request = Search("/search/a?rate=0");
        if (accept is not null)
        {
            request.Headers.Add("Accept", accept);
        }

        using var response = await server.Client.SendAsync(request);
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());

        Assert.Equal(type, response.Content.Headers.ContentType?.ToString());
        Assert.Equal(
            "The code field has the wrong length.",
            problem.RootElement.GetProperty("errors").GetProperty("code")[0].GetString());
    }

    private static string Levels(int count, string last) =>
        string.Concat(Enumerable.Repeat("""{"next":""", count)) + last + new string('}', count);

    // Deep, but within what is read.
    [Fact]
    public Task AcceptsABodyAsDeepAsIsRead() =>
        Accepts(Post("/nested", $$"""{"deep":{{Levels(61, """{"letter":"a"}""")}}}"""));

    [Theory]
    [InlineData(40, """{"letter":"ab"}""")]
    [InlineData(40, """{"letter":5}""")]
    [InlineData(61, """{"letter":"ab"}""")]
    [InlineData(70, "{}")]
    [InlineData(200, "{}")]
    public async Task RefusesADeepBodyThatIsWrong(int levels, string last)
    {
        using var response = await server.Client.SendAsync(
            Post("/nested", $$"""{"deep":{{Levels(levels, last)}}}"""));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Theory]
    [InlineData("least=2", "least")]
    [InlineData("mark=no", "mark")]
    public Task RejectsABrokenOptionalCookie(string cookie, string error) =>
        Rejects(Search("/count", ("Cookie", cookie)), error);

    [Fact]
    public Task AcceptsAbsentCookies() => Accepts(Search("/count"));

    [Theory]
    [InlineData("""{"required":"r"}""")]
    [InlineData("""{"required":"r","code":"ab","count":10,"tags":["a"]}""")]
    public Task AcceptsAValidBody(string json) => Accepts(Post("/things", json));

    private static HttpRequestMessage Search(string path, params (string, string)[] headers)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, path);
        foreach (var (name, value) in headers)
        {
            request.Headers.Add(name, value);
        }

        return request;
    }

    [Theory]
    [InlineData("/search/a?rate=0", "code")]
    [InlineData("/search/ab?rate=0&q=a", "q")]
    [InlineData("/search/ab?rate=0&limit=6", "limit")]
    [InlineData("/search/ab?rate=0.6", "rate")]
    [InlineData("/search/ab?rate=0&tags=a,b,c", "tags")]
    [InlineData("/search/ab?rate=0&ids=1", "ids")]
    public Task RejectsABrokenParameter(string path, string error) => Rejects(Search(path), error);

    [Theory]
    [InlineData("x-trace", "no", "trace")]
    [InlineData("Cookie", "theme=A1", "theme")]
    public Task RejectsABrokenHeaderOrCookie(string name, string value, string error) =>
        Rejects(Search("/search/ab?rate=0", (name, value)), error);

    /// <summary>The names of what a problem says is broken, in order.</summary>
    private async Task Names(HttpRequestMessage request, params string[] names)
    {
        var before = Counter.Calls;
        using var response = await server.Client.SendAsync(request);
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal(
            names.Order(StringComparer.Ordinal),
            problem.RootElement.GetProperty("errors").EnumerateObject()
                .Select(found => found.Name.ToLowerInvariant())
                .Order(StringComparer.Ordinal));
        Assert.Equal(before, Counter.Calls);
    }

    private static HttpRequestMessage With(
        HttpRequestMessage request, params (string Name, string Value)[] headers)
    {
        foreach (var (name, value) in headers)
        {
            request.Headers.Add(name, value);
        }

        return request;
    }

    private const string GoodThing = """{"required":"r"}""";

    private const string BadThing = """{"required":"r","code":"a"}""";

    [Theory]
    [InlineData("tags=a,b", "tags")]
    [InlineData("ids=1", "ids")]
    [InlineData("kinds=a&tags=a,b&ids=1", "ids", "tags")]
    public Task NamesABrokenBodyAndListsTogether(string query, params string[] lists) =>
        Names(Post($"/combined?{query}", BadThing), [.. lists, "code"]);

    [Theory]
    [InlineData("x-days", "Mon, 06 May 2024 07:08:09 GMT, Tue, 07 May 2024 07:08:09 GMT", "days")]
    [InlineData("Cookie", "colors=a%2Cb", "colors")]
    [InlineData("Cookie", "least=2", "least")]
    public Task NamesABrokenBodyAndAHeaderOrCookieTogether(string header, string value, string name) =>
        Names(With(Post("/combined", BadThing), (header, value)), "code", name);

    [Fact]
    public Task NamesEveryBrokenValueTogether() => Names(
        With(
            Post("/combined?tags=a,b&ids=1", BadThing),
            ("x-days", "Mon, 06 May 2024 07:08:09 GMT, Tue, 07 May 2024 07:08:09 GMT"),
            ("Cookie", "colors=a%2Cb; least=2; mark=1")),
        "code", "colors", "days", "ids", "least", "mark", "tags");

    [Theory]
    [InlineData("""colors=a%2Cb; least=2""", "colors", "least")]
    [InlineData("""mark=1""", "mark")]
    public Task NamesBrokenCookiesWithoutOtherErrors(string cookies, params string[] names) =>
        Names(With(Post("/combined", GoodThing), ("Cookie", cookies)), names);

    // One message for each constraint, as for a value ASP.NET Core binds.
    [Fact]
    public async Task ReportsEachConstraintACookieBreaks()
    {
        using var response = await server.Client.SendAsync(
            With(Post("/combined", GoodThing), ("Cookie", "mark=1")));
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());

        Assert.Equal(2, problem.RootElement.GetProperty("errors").GetProperty("mark").GetArrayLength());
    }

    // Optional lists that are not sent are not counted, and a default one meets its limits.
    [Fact]
    public Task AcceptsAbsentLists() => Accepts(Post("/combined", GoodThing));

    [Fact]
    public Task AcceptsValidListsAndCookies() => Accepts(With(
        Post("/combined?tags=a&ids=1&ids=2", GoodThing),
        ("x-days", "Mon, 06 May 2024 07:08:09 GMT"),
        ("Cookie", "colors=a; least=3; mark=ab")));

    // A list of names is no value of an enum cookie, which is not read as one not sent.
    [Theory]
    [InlineData("color=red,dark-blue")]
    [InlineData("least=3; color=red,dark-blue; mark=ab")]
    public async Task RefusesACookieListingEnumNamesBesideConstrainedOnes(string cookies)
    {
        var before = Counter.Calls;
        using var response = await server.Client.SendAsync(
            With(Post("/combined", GoodThing), ("Cookie", cookies)));
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        // It cannot be read, so no list of errors names it.
        Assert.False(problem.RootElement.TryGetProperty("errors", out _));
        Assert.Equal(before, Counter.Calls);
    }

    // It is read after validation, so the constraints a request breaks are listed first, as
    // beside a name the enum does not declare.
    [Theory]
    [InlineData("color=red,dark-blue")]
    [InlineData("color=green")]
    public Task ListsBrokenConstraintsBeforeAnEnumCookieThatCannotBeRead(string cookie) => Names(
        With(Post("/combined?tags=a,b", BadThing), ("Cookie", $"least=2; {cookie}")),
        "code", "least", "tags");

    [Fact]
    public Task AcceptsAnEnumCookieBesideConstrainedOnes() => Accepts(With(
        Post("/combined", GoodThing), ("Cookie", "least=3; color=dark-blue; mark=ab")));

    private static HttpRequestMessage Note(string path, string text) =>
        new(HttpMethod.Post, path)
        {
            Content = new StringContent(text, Encoding.UTF8, "text/plain"),
        };

    [Fact]
    public Task NamesBrokenTextAndListsTogether() => Names(
        With(Note("/annotate?tags=a,b", "abcd"), ("Cookie", "colors=a%2Cb")),
        "colors", "note", "tags");

    [Theory]
    [InlineData("/annotate?tags=a,b", "abc", "tags")]
    [InlineData("/annotate", "abcd", "note")]
    public Task NamesWhatIsBrokenBesideValidText(string path, string text, string name) =>
        Names(Note(path, text), name);

    // The text is read to be checked, and again for the service.
    [Fact]
    public Task AcceptsValidText() => Accepts(Note("/annotate?tags=a", "abc"));

    [Theory]
    [InlineData("/search/ab?rate=0.5")]
    [InlineData("/search/ab?rate=0&q=ab&limit=5&tags=a,b&ids=1&ids=2")]
    public Task AcceptsValidParameters(string path) => Accepts(Search(path));
}
