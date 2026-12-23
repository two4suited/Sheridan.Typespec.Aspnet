using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
#if CONTROLLERS
using Microsoft.AspNetCore.Mvc.ApiExplorer;
#endif
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Results.Tests;

/// <summary>Answers each operation with the case the request asks for.</summary>
public sealed class OutService : IOutService
{
    private static readonly Widget Sprocket = new() { Name = "sprocket" };

    private static readonly Problem Trouble = new() { Message = "trouble" };

    public Task<OutHeadersResult> HeadersAsync(CancellationToken cancellationToken) =>
        Task.FromResult<OutHeadersResult>(new OutHeadersResult.Ok(
            Sprocket,
            "v1",
            Count: 3,
            At: new DateTimeOffset(2024, 5, 6, 7, 8, 9, TimeSpan.Zero),
            Color: Color.DarkBlue,
            Flag: true,
            Tags: ["a", "b"],
            Ids: [1, 2],
            Stamp: DateTimeOffset.UnixEpoch.AddSeconds(5),
            Location: new Uri("https://example.com/w/1"),
            Cookies: ["a=1; Path=/; HttpOnly", "b=2; Path=/"]));

    public Task<OutCreateResult> CreateAsync(string @as, CancellationToken cancellationToken) =>
        Task.FromResult<OutCreateResult>(@as switch
        {
            "created" => new OutCreateResult.Created(Sprocket, new Uri("/w/1", UriKind.Relative)),
            "accepted" => new OutCreateResult.Accepted(),
            _ => new OutCreateResult.BadRequest(Trouble),
        });

    public Task<OutManyResult> ManyAsync(int status, CancellationToken cancellationToken) =>
        Task.FromResult<OutManyResult>(status switch
        {
            200 => new OutManyResult.Ok(Sprocket),
            201 => new OutManyResult.Created(Sprocket),
            202 => new OutManyResult.Accepted(Sprocket),
            204 => new OutManyResult.NoContent(),
            400 => new OutManyResult.BadRequest(Trouble),
            401 => new OutManyResult.Unauthorized(),
            403 => new OutManyResult.Forbidden(Trouble),
            404 => new OutManyResult.NotFound(),
            409 => new OutManyResult.Conflict(Trouble),
            418 => new OutManyResult.Status418(),
            422 => new OutManyResult.UnprocessableEntity(),
            429 => new OutManyResult.TooManyRequests(30),
            500 => new OutManyResult.InternalServerError(Trouble),
            _ => new OutManyResult.ServiceUnavailable(Trouble),
        });

    public Task<OutRangeResult> RangeAsync(int status, CancellationToken cancellationToken) =>
        Task.FromResult<OutRangeResult>(status switch
        {
            200 => new OutRangeResult.Ok(Sprocket),
            >= 400 and < 500 => new OutRangeResult.ClientError(status, Trouble),
            >= 500 => new OutRangeResult.ServerError(status),
            _ => new OutRangeResult.Default(status, Trouble),
        });

    public Task<OutTextResult> TextAsync(CancellationToken cancellationToken) =>
        Task.FromResult<OutTextResult>(new OutTextResult.Ok("a,b"));

    public Task<OutNumberResult> NumberAsync(CancellationToken cancellationToken) =>
        Task.FromResult<OutNumberResult>(new OutNumberResult.Accepted(42));

    public Task<OutBytesResult> BytesAsync(int status, CancellationToken cancellationToken) =>
        Task.FromResult<OutBytesResult>(status == 200
            ? new OutBytesResult.Ok([1, 2])
            : new OutBytesResult.PartialContent([3]));

    public Task<OutKindsResult> KindsAsync(CancellationToken cancellationToken) =>
        Task.FromResult<OutKindsResult>(new OutKindsResult.Ok(Sprocket));

    public Task<OutOthersResult> OthersAsync(CancellationToken cancellationToken) =>
        Task.FromResult<OutOthersResult>(new OutOthersResult.Ok(Sprocket));

    public Task<OutLinesResult> LinesAsync(CancellationToken cancellationToken) =>
        Task.FromResult<OutLinesResult>(new OutLinesResult.Ok("a,b"));

    public Task<OutMaybeResult> MaybeAsync(bool found, CancellationToken cancellationToken) =>
        Task.FromResult<OutMaybeResult>(new OutMaybeResult.Ok(found ? Sprocket : null));

    public Task<OutEchoResult> EchoAsync(string contentType, int count, CancellationToken cancellationToken) =>
        Task.FromResult<OutEchoResult>(new OutEchoResult.Ok(count + 1));

    public Task<OutColorResult> ColorAsync(bool found, CancellationToken cancellationToken) =>
        Task.FromResult<OutColorResult>(new OutColorResult.Ok(found ? Color.DarkBlue : null));

    public Task<OutPaintResult> PaintAsync(
        string text, string contentType, int count, CancellationToken cancellationToken) =>
        Task.FromResult<OutPaintResult>(new OutPaintResult.Ok($"<{text}>{count}</{text}>"));

    public Task<OutPetResult> PetAsync(Pet pet, CancellationToken cancellationToken) =>
        Task.FromResult<OutPetResult>(new OutPetResult.NoContent());

    public Task<OutFailResult> FailAsync(CancellationToken cancellationToken) =>
        throw new InvalidOperationException("a secret detail");

    public Task<OutDoubleResult> DoubleAsync(int value, CancellationToken cancellationToken) =>
        Task.FromResult<OutDoubleResult>(new OutDoubleResult.NoContent());

    public Task<OutBrokenResult> BrokenAsync(CancellationToken cancellationToken) =>
        Task.FromResult<OutBrokenResult>(default);
}

/// <summary>Answers each XML operation with a fixed value.</summary>
public sealed class XmlOutService : IXmlOutService
{
    public Task<XmlOutTaggedResult> TaggedAsync(CancellationToken cancellationToken) =>
        Task.FromResult<XmlOutTaggedResult>(
            new XmlOutTaggedResult.Ok(new Tagged { Id = 7, Title = "Dune", Note = null }));

    public Task<XmlOutListsResult> ListsAsync(CancellationToken cancellationToken) =>
        Task.FromResult<XmlOutListsResult>(new XmlOutListsResult.Ok(new Lists
        {
            Colors = ["red", "green"],
            Tags = ["a", "b"],
            Books = [new Book { Title = "Emma" }],
            Empty = [],
        }));

    public Task<XmlOutTextResult> TextAsync(CancellationToken cancellationToken) =>
        Task.FromResult<XmlOutTextResult>(
            new XmlOutTextResult.Ok(new WithText { Language = "en", Content = "hello" }));

    public Task<XmlOutSpacedResult> SpacedAsync(CancellationToken cancellationToken) =>
        Task.FromResult<XmlOutSpacedResult>(
            new XmlOutSpacedResult.Ok(new Spaced { Id = 1, Title = "Dune" }));

    public Task<XmlOutDictionaryResult> DictionaryAsync(CancellationToken cancellationToken) =>
        Task.FromResult<XmlOutDictionaryResult>(new XmlOutDictionaryResult.Ok(new Labels
        {
            Metadata = new Dictionary<string, string> { ["Color"] = "blue", ["Count"] = "2", ["bad key"] = "a\u0001b" },
        }));
}

public class Server : IAsyncLifetime
{
    private WebApplication? app;

    protected virtual string Environment => "Production";

    public HttpClient Client { get; private set; } = new();

    public IServiceProvider Services => app!.Services;

    /// <summary>What a host adds to the generated registrations.</summary>
    protected virtual void Configure(IServiceCollection services)
    {
    }

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { EnvironmentName = Environment });
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddResultsApi();
        builder.Services.AddScoped<IOutService, OutService>();
        builder.Services.AddScoped<IXmlOutService, XmlOutService>();
        Configure(builder.Services);
        app = builder.Build();
        app.UseResultsApi();
        app.MapResultsApi();
        // Endpoints of the host, which answer as ASP.NET Core does.
        app.MapGet("/host/missing", () => Microsoft.AspNetCore.Http.Results.StatusCode(404));
        app.MapGet("/host/refused", () => Microsoft.AspNetCore.Http.Results.StatusCode(401));
        app.MapGet("/host/fail", string () => throw new InvalidOperationException("secret"));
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

public class ResultTests(Server server) : IClassFixture<Server>
{
    private async Task<(int Status, string? Type, string Body, Func<string, string?> Header)> Get(
        string path, HttpMethod? method = null, HttpContent? content = null)
    {
        var request = new HttpRequestMessage(method ?? HttpMethod.Get, path) { Content = content };
        var response = await server.Client.SendAsync(request);
        string? Header(string name) =>
            response.Headers.TryGetValues(name, out var found)
            || response.Content.Headers.TryGetValues(name, out found)
                ? string.Join("|", found)
                : null;
        return (
            (int)response.StatusCode,
            response.Content.Headers.ContentType?.MediaType,
            await response.Content.ReadAsStringAsync(),
            Header);
    }

    [Fact]
    public async Task WritesEveryHeader()
    {
        var (status, _, body, header) = await Get("/out/headers");

        Assert.Equal(200, status);
        Assert.Equal("""{"name":"sprocket"}""", body);
        Assert.Equal("v1", header("etag"));
        Assert.Equal("3", header("x-count"));
        Assert.Equal("Mon, 06 May 2024 07:08:09 GMT", header("x-at"));
        Assert.Equal("dark-blue", header("x-color"));
        Assert.Equal("true", header("x-flag"));
        Assert.Equal("a, b", header("x-tags"));
        Assert.Equal("1, 2", header("x-ids"));
        Assert.Equal("5", header("stamp"));
        Assert.Equal("https://example.com/w/1", header("location"));
        // Two header lines, not one joined with a comma.
        Assert.Equal("a=1; Path=/; HttpOnly|b=2; Path=/", header("set-cookie"));
    }

    [Theory]
    [InlineData("created", 201, "/w/1", """{"name":"sprocket"}""")]
    [InlineData("accepted", 202, null, "")]
    [InlineData("bad", 400, null, """{"message":"trouble"}""")]
    public async Task AnswersEachCase(string @as, int expected, string? location, string text)
    {
        var (status, _, body, header) = await Get($"/out/create?as={@as}", HttpMethod.Post);

        Assert.Equal(expected, status);
        Assert.Equal(location, header("location"));
        Assert.Equal(text, body);
    }

    [Theory]
    [InlineData(200, true)]
    [InlineData(201, true)]
    [InlineData(202, true)]
    [InlineData(204, false)]
    [InlineData(400, true)]
    [InlineData(401, false)]
    [InlineData(403, true)]
    [InlineData(404, false)]
    [InlineData(409, true)]
    [InlineData(418, false)]
    [InlineData(422, false)]
    [InlineData(429, false)]
    [InlineData(500, true)]
    [InlineData(503, true)]
    public async Task AnswersEveryStatusOfALongList(int expected, bool hasBody)
    {
        var (status, type, body, header) = await Get($"/out/many?status={expected}");

        Assert.Equal(expected, status);
        Assert.Equal(hasBody, body.Length > 0);
        Assert.Equal(
            hasBody ? expected == 503 ? "application/problem+json" : "application/json" : null,
            type);
        Assert.Equal(expected == 429 ? "30" : null, header("retry-after"));
    }

    [Theory]
    [InlineData(200)]
    [InlineData(451)]
    [InlineData(502)]
    [InlineData(302)]
    public async Task AnswersWithTheStatusOfARange(int expected)
    {
        var (status, _, _, _) = await Get($"/out/range?status={expected}");

        // A redirect without a location is left as it is.
        Assert.Equal(expected, status);
    }

    [Theory]
    [InlineData("/out/text", 200, "text/csv", "a,b")]
    [InlineData("/out/number", 202, "text/plain", "42")]
    [InlineData("/out/bytes?status=200", 200, "image/png", "\u0001\u0002")]
    [InlineData("/out/bytes?status=206", 206, "application/octet-stream", "\u0003")]
    public async Task SendsBodiesAsTheirContentType(string path, int expected, string type, string text)
    {
        var found = await Get(path);

        Assert.Equal((expected, type, text), (found.Status, found.Type, found.Body));
    }

    [Theory]
    [InlineData("true", """{"name":"sprocket"}""")]
    [InlineData("false", "")]
    public async Task LeavesOutAnOptionalBody(string found, string expected)
    {
        var (status, _, body, _) = await Get($"/out/maybe?found={found}");

        Assert.Equal(200, status);
        Assert.Equal(expected, body);
    }

    [Theory]
    [InlineData("true", "\"dark-blue\"")]
    [InlineData("false", "")]
    public async Task LeavesOutAnOptionalValue(string found, string expected)
    {
        var (status, _, body, _) = await Get($"/out/color?found={found}");

        Assert.Equal(200, status);
        Assert.Equal(expected, body);
    }

    [Theory]
    [InlineData("/out/kinds", null, "application/json")]
    [InlineData("/out/kinds", "application/vnd.demo+json", "application/vnd.demo+json")]
    [InlineData("/out/kinds", "application/json;q=0.5, application/vnd.demo+json", "application/vnd.demo+json")]
    [InlineData("/out/kinds", "application/*", "application/json")]
    [InlineData("/out/kinds", "text/html", "application/json")]
    [InlineData("/out/lines", "text/plain", "text/plain")]
    [InlineData("/out/lines", "text/csv, text/plain;q=0.1", "text/csv")]
    [InlineData("/out/lines", "*/*", "text/csv")]
    [InlineData("/out/kinds", "application/json;q=0.5, */*", "application/vnd.demo+json")]
    [InlineData("/out/lines", "text/csv;q=0, */*", "text/plain")]
    public async Task SendsTheContentTypeTheRequestAccepts(string path, string? accept, string expected)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (accept is not null)
        {
            request.Headers.TryAddWithoutValidation("Accept", accept);
        }

        var response = await server.Client.SendAsync(request);

        Assert.Equal(200, (int)response.StatusCode);
        Assert.Equal(expected, response.Content.Headers.ContentType?.MediaType);
        Assert.Contains("Accept", response.Headers.Vary);
    }

    [Fact]
    public async Task SendsAStringAsItsContentType()
    {
        var content = new StringContent("4", Encoding.UTF8, "text/plain");

        var (_, type, body, _) = await Get("/out/paint?text=b", HttpMethod.Post, content);

        Assert.Equal(("application/xml", "<b>4</b>"), (type, body));
    }

    [Fact]
    public async Task ReadsAndWritesNumbersAsText()
    {
        var content = new StringContent("4", Encoding.UTF8, "text/plain");

        var (_, _, body, _) = await Get("/out/echo", HttpMethod.Post, content);

        Assert.Equal("5", body);
    }

    [Fact]
    public async Task FailsWhenAServiceReturnsNothing()
    {
        var (status, _, body, _) = await Get("/out/broken");

        Assert.Equal(500, status);
        Assert.DoesNotContain("name", body);
    }
}

/// <summary>A host with JSON settings of its own.</summary>
public class XmlResponseTests(Server server) : IClassFixture<Server>
{
    private async Task<(string? Type, string Body)> Read(string path)
    {
        using var response = await server.Client.GetAsync(path);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (response.Content.Headers.ContentType?.MediaType, await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("/xml/tagged", """<Tagged id="7"><renamed>Dune</renamed></Tagged>""")]
    [InlineData(
        "/xml/lists",
        "<Lists><colors><string>red</string><string>green</string></colors>"
        + "<tags>a</tags><tags>b</tags><AllBooks><XmlBook><title>Emma</title></XmlBook></AllBooks>"
        + "<empty /></Lists>")]
    [InlineData("/xml/text", """<WithText language="en">hello</WithText>""")]
    [InlineData(
        "/xml/spaced",
        """<smp:Spaced xmlns:smp="http://example.com/schema"><id>1</id><smp:title>Dune</smp:title></smp:Spaced>""")]
    [InlineData("/xml/dictionary", "<Labels><metadata><Color>blue</Color><Count>2</Count><bad_x0020_key>a\uFFFDb</bad_x0020_key></metadata></Labels>")]
    public async Task WritesTheXmlTheDecoratorsDescribe(string path, string expected)
    {
        var (type, body) = await Read(path);

        Assert.Equal("application/xml", type);
        Assert.Equal(expected, body);
    }
}

public sealed class OwnJsonServer : Server
{
    protected override void Configure(IServiceCollection services) =>
        services.ConfigureHttpJsonOptions(options =>
        {
            options.SerializerOptions.WriteIndented = true;
            options.SerializerOptions.NewLine = "\n";
            options.SerializerOptions.AllowTrailingCommas = true;
        });
}

/// <summary>Both styles follow the HTTP JSON options, for requests and responses.</summary>
public sealed class OwnJsonTests(OwnJsonServer server) : IClassFixture<OwnJsonServer>
{
    [Theory]
    [InlineData(200, "application/json", "name", "sprocket")]
    [InlineData(201, "application/json", "name", "sprocket")]
    [InlineData(202, "application/json", "name", "sprocket")]
    [InlineData(400, "application/json", "message", "trouble")]
    [InlineData(403, "application/json", "message", "trouble")]
    [InlineData(503, "application/problem+json", "message", "trouble")]
    public async Task WritesResponsesWithThem(int status, string type, string name, string value)
    {
        using var response = await server.Client.GetAsync($"/out/many?status={status}");

        Assert.Equal(type, response.Content.Headers.ContentType?.MediaType);
        Assert.Equal(
            $"{{\n  \"{name}\": \"{value}\"\n}}", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task ReadsRequestsWithThem()
    {
        var content = new StringContent("{\"kind\":\"cat\",}", Encoding.UTF8, "application/json");

        using var response = await server.Client.PostAsync("/out/pet", content);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }
}

public sealed class DevelopmentServer : Server
{
    protected override string Environment => "Development";
}

/// <summary>Every failure is answered with a problem, in each environment.</summary>
public abstract class ProblemTests(Server server)
{
    protected async Task<(int Status, string? Type, string Body)> Send(HttpRequestMessage request)
    {
        using var response = await server.Client.SendAsync(request);
        return (
            (int)response.StatusCode,
            response.Content.Headers.ContentType?.MediaType,
            await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("POST", "/out/double", null, 400)]
    [InlineData("POST", "/out/double?value=two", null, 400)]
    [InlineData("POST", "/out/pet", "{", 400)]
    [InlineData("POST", "/out/pet", "{}", 400)]
    [InlineData("POST", "/out/pet", "{\"kind\":\"dog\"}", 400)]
    public async Task AnswersTheSendersMistakeWithAProblem(
        string method, string path, string? json, int expected)
    {
        string? first = null;
        foreach (var accept in Accepted)
        {
            var request = Request(new HttpMethod(method), path, accept);
            if (json is not null)
            {
                request.Content = new StringContent(json, Encoding.UTF8, "application/json");
            }

            var (status, type, body) = await Send(request);

            Assert.Equal((expected, "application/problem+json"), (status, type));
            Assert.DoesNotContain("Exception", body);
            // The same problem, whatever the sender says it accepts.
            first ??= Untraced(body);
            Assert.Equal(first, Untraced(body));
        }
    }

    // No generated endpoint is reached, so ASP.NET Core answers as its Accept header allows.
    [Theory]
    [InlineData("GET", "/nowhere", null, 404)]
    [InlineData("PUT", "/out/headers", null, 405)]
    [InlineData("POST", "/out/echo", "{}", 415)]
    [InlineData("GET", "/host/missing", null, 404)]
    [InlineData("GET", "/host/refused", null, 401)]
    public async Task LeavesOtherProblemsToFollowAccept(
        string method, string path, string? json, int expected)
    {
        foreach (var accept in Accepted)
        {
            var request = Request(new HttpMethod(method), path, accept);
            if (json is not null)
            {
                request.Content = new StringContent(json, Encoding.UTF8, "application/json");
            }

            var (status, type, _) = await Send(request);

            var allowed = accept is null or "application/json";
            Assert.Equal(
                (expected, allowed ? "application/problem+json" : "text/plain"),
                (status, type));
        }
    }

    // Values of Accept that allow JSON, and values that do not.
    private static readonly string?[] Accepted =
    [
        null, "application/json", "text/plain", "text/html", "application/xml",
        "image/png, text/*;q=0.5",
    ];

    protected static HttpRequestMessage Request(HttpMethod method, string path, string? accept)
    {
        var request = new HttpRequestMessage(method, path);
        if (accept is not null)
        {
            request.Headers.Add("Accept", accept);
        }

        return request;
    }

    // A problem without what differs from request to request.
    private static string Untraced(string body)
    {
        var problem = JsonNode.Parse(body)!.AsObject();
        Assert.True(problem.Remove("traceId"));
        return problem.ToJsonString();
    }

    [Theory]
    [InlineData(401)]
    [InlineData(404)]
    public async Task LeavesADeclaredErrorWithoutABody(int expected)
    {
        var (status, _, body) = await Send(
            new HttpRequestMessage(HttpMethod.Get, $"/out/many?status={expected}"));

        Assert.Equal((expected, ""), (status, body));
    }

    [Fact]
    public async Task SendsADeclaredErrorAsItIs()
    {
        var (status, type, body) = await Send(
            new HttpRequestMessage(HttpMethod.Get, "/out/many?status=409"));

        Assert.Equal((409, "application/json", """{"message":"trouble"}"""), (status, type, body));
    }
}

#if CONTROLLERS
/// <summary>What MVC reads of the actions, which documents are made from.</summary>
public sealed class DeclaredResponseTests(Server server) : IClassFixture<Server>
{
    [Theory]
    [InlineData("out/many", "200:Widget 201:Widget 202:Widget 204:- 400:Problem 401:- 403:Problem "
        + "404:- 409:Problem 418:- 422:- 429:- 500:Problem 503:Problem")]
    [InlineData("out/create", "201:Widget 202:- 400:Problem")]
    public void DeclaresEveryStatusAndItsBody(string path, string expected)
    {
        var described = server.Services.GetRequiredService<IApiDescriptionGroupCollectionProvider>()
            .ApiDescriptionGroups.Items
            .SelectMany(group => group.Items)
            .Single(item => item.RelativePath == path);

        var found = described.SupportedResponseTypes
            .OrderBy(response => response.StatusCode)
            .Select(response => $"{response.StatusCode}:"
                + (response.Type is { } type && type != typeof(void) ? type.Name : "-"));

        Assert.Equal(expected, string.Join(" ", found));
    }
}
#endif

public sealed class ProductionProblemTests(Server server)
    : ProblemTests(server), IClassFixture<Server>
{
    [Theory]
    [InlineData("text/plain")]
    [InlineData("application/xml")]
    public async Task LeavesAFailureOfTheHostToFollowAccept(string accept)
    {
        var (status, type, body) = await Send(Request(HttpMethod.Get, "/host/fail", accept));

        // ASP.NET Core's exception handler sends no body.
        Assert.Equal((500, null, ""), (status, type, body));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("text/plain")]
    [InlineData("text/html")]
    [InlineData("application/xml")]
    public async Task SaysNothingOfAFailure(string? accept)
    {
        var (status, type, body) = await Send(Request(HttpMethod.Get, "/out/fail", accept));

        Assert.Equal((500, "application/problem+json"), (status, type));
        Assert.Contains("\"status\":500", body);
        Assert.DoesNotContain("secret", body);
        Assert.DoesNotContain("Exception", body);
    }
}

public sealed class DevelopmentProblemTests(DevelopmentServer server)
    : ProblemTests(server), IClassFixture<DevelopmentServer>
{
    [Theory]
    [InlineData("text/plain")]
    [InlineData("application/xml")]
    public async Task LeavesAFailureOfTheHostToTheDeveloperPage(string accept)
    {
        var (status, type, body) = await Send(Request(HttpMethod.Get, "/host/fail", accept));

        Assert.Equal((500, "text/plain"), (status, type));
        Assert.Contains("secret", body);
    }

    // ASP.NET Core's developer page answers a browser, and others with a problem showing what failed.
    [Theory]
    [InlineData("text/plain", "application/problem+json")]
    [InlineData("application/xml", "application/problem+json")]
    [InlineData("text/html", "text/html")]
    public async Task ShowsAFailureWhateverIsAccepted(string accept, string expected)
    {
        var (status, type, body) = await Send(Request(HttpMethod.Get, "/out/fail", accept));

        Assert.Equal((500, expected), (status, type));
        Assert.Contains("secret", body);
    }

    [Fact]
    public async Task ShowsAFailure()
    {
        var (status, _, body) = await Send(new HttpRequestMessage(HttpMethod.Get, "/out/fail"));

        Assert.Equal(500, status);
        Assert.Contains("secret", body);
    }
}

public sealed class CustomizedProblemServer : Server
{
    protected override void Configure(IServiceCollection services)
    {
        services.Configure<ProblemDetailsOptions>(options =>
            options.CustomizeProblemDetails = context => context.ProblemDetails.Extensions["by"] = "host");
        // Registered after the API's own, and still writes what it takes.
        services.AddSingleton<IProblemDetailsWriter, CsvProblemWriter>();
    }

    /// <summary>A writer of the host's, for those who ask for CSV.</summary>
    private sealed class CsvProblemWriter : IProblemDetailsWriter
    {
        public bool CanWrite(ProblemDetailsContext context) =>
            context.HttpContext.Request.Headers.Accept == "text/csv";

        public ValueTask WriteAsync(ProblemDetailsContext context) =>
            new(context.HttpContext.Response.WriteAsync("the host's"));
    }
}

public sealed class CustomizedProblemTests(CustomizedProblemServer server)
    : IClassFixture<CustomizedProblemServer>
{
    private async Task<string> Ask(string accept)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/out/fail");
        request.Headers.Add("Accept", accept);
        using var response = await server.Client.SendAsync(request);
        return await response.Content.ReadAsStringAsync();
    }

    [Theory]
    [InlineData("application/json")]
    [InlineData("text/plain")]
    public async Task CustomizesAProblemWhateverIsAccepted(string accept) =>
        Assert.Contains("\"by\":\"host\"", await Ask(accept));

    [Fact]
    public async Task LeavesAProblemToAWriterOfTheHost() =>
        Assert.Equal("the host's", await Ask("text/csv"));
}

#if CONTROLLERS
/// <summary>A controller of the host, which MVC answers as it always has.</summary>
[Microsoft.AspNetCore.Mvc.ApiController]
public sealed class HostController : Microsoft.AspNetCore.Mvc.ControllerBase
{
    [Microsoft.AspNetCore.Mvc.HttpGet("host/controller/refused")]
    public void Refused() => Response.StatusCode = 401;
}

public sealed class XmlServer : Server
{
    protected override void Configure(IServiceCollection services) =>
        Microsoft.Extensions.DependencyInjection.MvcXmlMvcBuilderExtensions
            .AddXmlSerializerFormatters(services.AddControllers())
            .AddApplicationPart(typeof(HostController).Assembly);
}

public sealed class XmlProblemTests(XmlServer server) : IClassFixture<XmlServer>
{
    private async Task<(int Status, string? Type)> Ask(HttpMethod method, string path, string accept)
    {
        using var request = new HttpRequestMessage(method, path);
        request.Headers.Add("Accept", accept);
        using var response = await server.Client.SendAsync(request);
        return ((int)response.StatusCode, response.Content.Headers.ContentType?.MediaType);
    }

    [Theory]
    [InlineData("application/xml")]
    [InlineData("application/xml, application/json;q=0.5")]
    public async Task KeepsAGeneratedProblemJson(string accept)
    {
        Assert.Equal(
            (400, "application/problem+json"), await Ask(HttpMethod.Post, "/out/double", accept));
        Assert.Equal(
            (500, "application/problem+json"), await Ask(HttpMethod.Get, "/out/fail", accept));
    }

    [Theory]
    [InlineData("application/xml")]
    [InlineData("application/xml, application/json;q=0.5")]
    public async Task LeavesAProblemOfAControllerOfTheHostToMvc(string accept)
    {
        var (status, type) = await Ask(HttpMethod.Get, "/host/controller/refused", accept);

        // The default writer takes what allows JSON, as it did before.
        var expected = accept.Contains("json") ? "application/problem+json" : "application/problem+xml";
        Assert.Equal((401, expected), (status, type));
    }
}
#endif

/// <summary>The served document names every content type a response may be sent as.</summary>
public sealed class DocumentedContentTypeTests(DevelopmentServer server) : IClassFixture<DevelopmentServer>
{
    [Theory]
    [InlineData("/out/kinds", "application/json,application/vnd.demo+json")]
    [InlineData("/out/lines", "text/csv,text/plain")]
    [InlineData("/out/others", "application/json,application/vnd.demo+json", "default")]
    public async Task ListsEveryContentTypeOfAResponse(string path, string expected, string status = "200")
    {
        var document = JsonNode.Parse(await server.Client.GetStringAsync("/openapi/v1.json"))!;

        var content = document["paths"]![path]!["get"]!["responses"]![status]!["content"]!.AsObject();

        Assert.Equal(expected, string.Join(",", content.Select(pair => pair.Key).Order(StringComparer.Ordinal)));
    }
}
