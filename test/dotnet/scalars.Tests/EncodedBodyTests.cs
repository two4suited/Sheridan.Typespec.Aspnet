using System.Net;
using System.Reflection;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Scalars.Tests;

/// <summary>A service that answers each call with the body it was given.</summary>
public class Echo : DispatchProxy
{
    protected override object? Invoke(MethodInfo? method, object?[]? args)
    {
        var result = method!.ReturnType.GetGenericArguments()[0];
        var answer = result.GetNestedTypes().Single();
        // The cancellation token is last, and the body just before it.
        var body = args![^2];
        // One operation answers a time, which it is given as the time since 1970.
        if (method.Name == "OneAsync") body = DateTimeOffset.UnixEpoch + (TimeSpan)body!;
        var constructor = answer.GetConstructors().Single();
        var made = constructor.Invoke(constructor.GetParameters().Length == 0 ? [] : [body]);
        return typeof(Task).GetMethod(nameof(Task.FromResult))!
            .MakeGenericMethod(result)
            .Invoke(null, [Activator.CreateInstance(result, made)]);
    }
}

public sealed class EchoServer : IAsyncLifetime
{
    private WebApplication? app;

    public HttpClient Client { get; private set; } = new();

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddScalarsApi();
        builder.Services.AddSingleton(DispatchProxy.Create<IEncodedService, Echo>());
        app = builder.Build();
        app.UseScalarsApi();
        app.MapScalarsApi();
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

// Bodies that are not models, written as their `@encode` says, in either style.
public class EncodedBodyTests(EchoServer server) : IClassFixture<EchoServer>
{
    private const string Json = "application/json";
    private const string Text = "text/plain";
    private const string Form = "application/x-www-form-urlencoded";
    private const string Date = "Mon, 06 May 2024 07:08:09 GMT";

    private async Task<(HttpStatusCode Status, string Body)> Put(string path, string? body, string type)
    {
        using var content = body is null ? null : new StringContent(body, Encoding.UTF8, type);
        using var response = await server.Client.PutAsync($"/encoded/{path}", content);
        return (response.StatusCode, await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("seconds", "[1,90]")]
    [InlineData("named", "[1,90]")]
    [InlineData("nested", """{"a":[2,3]}""")]
    [InlineData("unix", """{"a":1767323045}""")]
    [InlineData("dates", $"""["{Date}",null]""")]
    [InlineData("bytes", """["-_8",""]""")]
    [InlineData("numbers", """["9007199254740993"]""")]
    [InlineData("small", "[1,255]")]
    [InlineData("small", "[]")]
    [InlineData("grid", "[[1,2],[]]")]
    [InlineData("small-map", """{"a":[3]}""")]
    [InlineData("small-text", """["1","255"]""")]
    [InlineData("blobs", """["AQI="]""")]
    [InlineData("flags", """{"a":"true","b":"false"}""")]
    [InlineData("blob", "\"-_8\"")]
    [InlineData("maybe", "5")]
    [InlineData("nullable", "5")]
    public async Task ReadsAndWritesJsonAsEncoded(string path, string body)
    {
        var (status, sent) = await Put(path, body, Json);

        Assert.Equal(HttpStatusCode.OK, status);
        Assert.Equal(body, sent);
    }

    [Theory]
    [InlineData("seconds", """["PT1S"]""")]
    [InlineData("seconds", "[1.5]")]
    [InlineData("seconds", "[null]")]
    [InlineData("seconds", "null")]
    [InlineData("seconds", "")]
    [InlineData("named", """["PT1S"]""")]
    [InlineData("nested", """{"a":["PT1S"]}""")]
    [InlineData("unix", """{"a":"2026-01-02T03:04:05Z"}""")]
    [InlineData("dates", """["2024-05-06T07:08:09Z"]""")]
    [InlineData("bytes", """["+/8="]""")]
    [InlineData("numbers", """["many"]""")]
    [InlineData("small", "\"AQI=\"")]
    [InlineData("small", "[256]")]
    [InlineData("grid", """["AQI="]""")]
    [InlineData("small-text", """["256"]""")]
    [InlineData("flags", """{"a":true}""")]
    [InlineData("one", "\"PT1S\"")]
    [InlineData("blob", "\"+/8=\"")]
    [InlineData("maybe", "\"PT1S\"")]
    [InlineData("nullable", "\"PT1S\"")]
    [InlineData("limited", "[]")]
    public async Task RefusesJsonThatIsNotAsEncoded(string path, string body)
    {
        var (status, _) = await Put(path, body, Json);

        Assert.Equal(HttpStatusCode.BadRequest, status);
    }

    [Fact]
    public async Task EncodesASingleValueEachWay()
    {
        var (status, sent) = await Put("one", "90500.5", Json);

        Assert.Equal(HttpStatusCode.OK, status);
        Assert.Equal("90", sent);
    }

    [Theory]
    [InlineData("maybe", null)]
    [InlineData("nullable", "null")]
    public async Task SendsNoBodyForNoValue(string path, string? body)
    {
        var (status, sent) = await Put(path, body, Json);

        Assert.Equal(HttpStatusCode.OK, status);
        Assert.Equal("", sent);
    }

    [Fact]
    public async Task ReportsAnEncodedBodyWithTheOtherBrokenValues()
    {
        var (status, problem) = await Put("limited?take=9", "[]", Json);

        Assert.Equal(HttpStatusCode.BadRequest, status);
        using var found = JsonDocument.Parse(problem);
        var broken = found.RootElement.GetProperty("errors").EnumerateObject();
        Assert.Equal(["body", "take"], broken.Select(error => error.Name).Order());
    }

    [Fact]
    public async Task ChecksAnEncodedBody()
    {
        var (status, _) = await Put("limited", "[1]", Json);

        Assert.Equal(HttpStatusCode.NoContent, status);
    }

    [Fact]
    public async Task ReadsAFormAsEncoded()
    {
        var (status, sent) = await Put("form", "a=5&b=90", Form);

        Assert.Equal(HttpStatusCode.OK, status);
        Assert.Equal("""{"a":5,"b":90}""", sent);
    }

    [Theory]
    [InlineData("small-xml", "<uint8><uint8>1</uint8><uint8>255</uint8></uint8>")]
    [InlineData("small-xml", "<uint8 />")]
    [InlineData("grid-xml", "<root><item><uint8>1</uint8><uint8>2</uint8></item><item /></root>")]
    [InlineData("map-xml", "<root><a><int32>1</int32><int32>2</int32></a><b /></root>")]
    [InlineData("small-text-xml", "<TextByte><TextByte>255</TextByte></TextByte>")]
    [InlineData("seconds-xml", "<Seconds><Seconds>5</Seconds><Seconds>90</Seconds></Seconds>")]
    [InlineData("dates-xml", $"<HttpDate><HttpDate>{Date}</HttpDate></HttpDate>")]
    public async Task ReadsAndWritesXmlAsEncoded(string path, string body)
    {
        var (status, sent) = await Put(path, body, "application/xml");

        Assert.Equal(HttpStatusCode.OK, status);
        Assert.Equal(body, sent);
    }

    [Theory]
    [InlineData("<uint8><uint8>256</uint8></uint8>")]
    [InlineData("AQI=")]
    public async Task RefusesXmlThatIsNotSmallNumbers(string body)
    {
        var (status, _) = await Put("small-xml", body, "application/xml");

        Assert.Equal(HttpStatusCode.BadRequest, status);
    }

    [Fact]
    public async Task ReadsSmallNumbersFromAForm()
    {
        var (status, sent) = await Put("small-form", "a=1&a=255&b=2", Form);

        Assert.Equal(HttpStatusCode.OK, status);
        Assert.Equal("""{"a":[1,255],"b":[2]}""", sent);
    }

    [Theory]
    [InlineData("text/seconds", "90")]
    [InlineData("text/date", Date)]
    [InlineData("text/unix", "1767323045")]
    [InlineData("text/url", "-_8")]
    [InlineData("text/base64", "+/8=")]
    [InlineData("text/flag", "true")]
    public async Task ReadsAndWritesTextAsEncoded(string path, string body)
    {
        var (status, sent) = await Put(path, body, Text);

        Assert.Equal(HttpStatusCode.OK, status);
        Assert.Equal(body, sent);
    }

    [Theory]
    [InlineData("text/seconds", "PT90S")]
    [InlineData("text/date", "2024-05-06T07:08:09Z")]
    [InlineData("text/unix", "2026-01-02T03:04:05Z")]
    [InlineData("text/url", "+/8=")]
    [InlineData("text/base64", "-_8")]
    [InlineData("text/flag", "yes")]
    public async Task RefusesTextThatIsNotAsEncoded(string path, string body)
    {
        var (status, _) = await Put(path, body, Text);

        Assert.Equal(HttpStatusCode.BadRequest, status);
    }

    [Fact]
    public async Task LeavesOutAnOptionalTextBody()
    {
        var (status, sent) = await Put("text/unix", null, Text);

        Assert.Equal(HttpStatusCode.OK, status);
        Assert.Equal("", sent);
    }
}
