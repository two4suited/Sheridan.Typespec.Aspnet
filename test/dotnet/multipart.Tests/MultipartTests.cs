using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Multipart.Tests;

// What a developer writes: a service that is given the parts of the form.
public sealed class Uploads : IUploadsService
{
    public async Task<UploadsCreateResult> CreateAsync(
        string contentType, UploadsCreateParts parts, CancellationToken cancellationToken)
    {
        using var copy = new MemoryStream();
        await parts.Picture.Content.CopyToAsync(copy, cancellationToken);
        var notes = new System.Collections.Generic.List<string>();
        foreach (var note in parts.Notes ?? [])
        {
            using var reader = new StreamReader(note.Content);
            notes.Add($"{note.FileName}:{await reader.ReadToEndAsync(cancellationToken)}");
        }

        return new UploadsCreateResult.Created(new Summary
        {
            Name = parts.Name,
            Count = parts.Count,
            Kind = parts.Kind,
            Title = $"{parts.Meta.Title}/{parts.Meta.Pages}",
            PictureSize = copy.Length,
            Tags = parts.Tags is null ? [] : [.. parts.Tags],
            Notes = [.. notes],
            Optional = parts.Extra ?? "none",
            Checked = $"{parts.Code}/{parts.Level}/{parts.Mode}/{parts.Size}/{parts.Figure}/{parts.Labels?.Length}",
            Small = parts.Small ?? [],
            Grids = parts.Grids,
            ByName = parts.ByName ?? [],
            Waited = parts.Wait is { } wait ? (int)wait.TotalSeconds : -1,
            Waits =
            [
                .. (parts.Waits ?? []).Select(each => (int)each.TotalSeconds),
                .. parts.WaitsByName.SelectMany(each => each.Values).SelectMany(each => each)
                    .Select(each => each is { } found ? (int)found.TotalSeconds : -1),
            ],
            Digits = [.. (parts.Digits ?? []).Select(each => (int)each)],
            Token = parts.Token ?? [],
            Tokens = [.. parts.Tokens, .. parts.Padded is { } padded ? [padded] : Array.Empty<byte[]>()],
        });
    }
}

/// <summary>A body of parts. Both styles are tested with these.</summary>
public class MultipartTests : IAsyncLifetime
{
    private WebApplication app = null!;
    private HttpClient client = null!;

    /// <summary>The largest body the server takes, or its own limit.</summary>
    protected virtual long? MaxBodySize => null;

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        if (MaxBodySize is { } size)
        {
            builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = size);
        }

        builder.Services.AddMultipartApi();
        builder.Services.AddScoped<IUploadsService, Uploads>();
        app = builder.Build();
        app.UseMultipartApi();
        app.MapMultipartApi();
        await app.StartAsync();
        client = new HttpClient
        {
            BaseAddress = new Uri(app.Services.GetRequiredService<IServer>()
                .Features.Get<IServerAddressesFeature>()!.Addresses.First()),
        };
    }

    public async Task DisposeAsync()
    {
        client.Dispose();
        await app.DisposeAsync();
    }

    public async Task<HttpStatusCode> SendsAPictureOf(int size)
    {
        var form = Form(picture: false);
        form.Add(Png(new string('a', size)), "picture", "p.png");
        return (await client.PostAsync("/uploads", form)).StatusCode;
    }

    private static ByteArrayContent Png(string bytes = "abc")
    {
        var content = new ByteArrayContent(Encoding.UTF8.GetBytes(bytes));
        content.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        return content;
    }

    private static MultipartFormDataContent Form(Action<MultipartFormDataContent>? change = null,
        bool name = true, bool picture = true, string meta = """{"title":"t","pages":7}""")
    {
        var form = new MultipartFormDataContent();
        if (name)
        {
            form.Add(new StringContent("rex"), "name");
        }

        form.Add(new StringContent("3"), "count");
        form.Add(new StringContent("scan"), "kind");
        form.Add(new StringContent(meta, Encoding.UTF8, "application/json"), "meta");
        if (picture)
        {
            form.Add(Png(), "picture", "p.png");
        }

        change?.Invoke(form);
        return form;
    }

    /// <summary>The numbers as JSON, which writes a list of bytes as text.</summary>
    private static string Numbers(byte[][][] held) => System.Text.Json.JsonSerializer.Serialize(
        held.Select(lists => lists.Select(list => list.Select(number => (int)number))));

    [Fact]
    public async Task ReadsEachKindOfPart()
    {
        var response = await client.PostAsync("/uploads", Form(form =>
        {
            form.Add(new StringContent("a"), "tags");
            form.Add(new StringContent("b"), "tags");
            form.Add(new StringContent("hello"), "notes", "n.txt");
            form.Add(new StringContent("x"), "extra");
            form.Add(new StringContent("30"), "wait");
            form.Add(new StringContent("[1,255]", Encoding.UTF8, "application/json"), "small");
            form.Add(new StringContent("[[1],[]]", Encoding.UTF8, "application/json"), "grids");
            form.Add(new StringContent("[[2,3]]", Encoding.UTF8, "application/json"), "grids");
            form.Add(new StringContent("""{"a":[4]}""", Encoding.UTF8, "application/json"), "byName");
            form.Add(new StringContent("[5,90]", Encoding.UTF8, "application/json"), "waits");
            form.Add(new StringContent("""{"a":[7,null]}""", Encoding.UTF8, "application/json"), "waitsByName");
            form.Add(new StringContent("""["1","255"]""", Encoding.UTF8, "application/json"), "digits");
            form.Add(new StringContent("-_8"), "token");
            form.Add(new StringContent("AQ"), "tokens");
            form.Add(new StringContent("Ag"), "tokens");
            form.Add(new StringContent("+/8="), "padded");
        }));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var summary = (await response.Content.ReadFromJsonAsync<Summary>())!;
        Assert.Equal("rex", summary.Name);
        Assert.Equal(3, summary.Count);
        Assert.Equal(Kind.Scan, summary.Kind);
        Assert.Equal("t/7", summary.Title);
        Assert.Equal(3, summary.PictureSize);
        Assert.Equal(["a", "b"], summary.Tags);
        Assert.Equal(["n.txt:hello"], summary.Notes);
        Assert.Equal("x", summary.Optional);
        Assert.Equal(30, summary.Waited);
        Assert.Equal([1, 255], summary.Small);
        Assert.Equal("[[[1],[]],[[2,3]]]", Numbers(summary.Grids));
        Assert.Equal([4], summary.ByName["a"]);
        Assert.Equal([5, 90, 7, -1], summary.Waits);
        Assert.Equal([1, 255], summary.Digits);
        Assert.Equal([251, 255], summary.Token);
        Assert.Equal("[[[1],[2],[251,255]]]", Numbers([summary.Tokens]));
    }

    [Fact]
    public async Task LeavesOutTheOptionalParts()
    {
        var response = await client.PostAsync("/uploads", Form());

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var summary = (await response.Content.ReadFromJsonAsync<Summary>())!;
        Assert.Empty(summary.Tags);
        Assert.Empty(summary.Notes);
        Assert.Equal("none", summary.Optional);
        // Null, and not the default of the type, for a number and a duration too.
        Assert.Equal("/////", summary.Checked);
        Assert.Equal(-1, summary.Waited);
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task RefusesAPartThatIsMissing(bool name, bool picture)
    {
        var response = await client.PostAsync("/uploads", Form(name: name, picture: picture));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var missing = name ? "picture" : "name";
        Assert.Equal($"The part \"{missing}\" is required.", problem.RootElement.GetProperty("detail").GetString());
    }

    [Fact]
    public async Task RefusesAPartSentTwiceThatIsSentOnce()
    {
        var response = await client.PostAsync("/uploads", Form(form =>
        {
            form.Add(new StringContent("x"), "extra");
            form.Add(new StringContent("y"), "extra");
        }));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task RefusesAFileOfAnotherContentType()
    {
        var form = Form(picture: false);
        var content = new ByteArrayContent([1, 2]);
        content.Headers.ContentType = new MediaTypeHeaderValue("image/gif");
        form.Add(content, "picture", "p.gif");

        Assert.Equal(HttpStatusCode.UnsupportedMediaType,
            (await client.PostAsync("/uploads", form)).StatusCode);
    }

    [Theory]
    [InlineData("count", "many")]
    [InlineData("kind", "other")]
    public async Task RefusesAValueOfTheWrongType(string part, string text)
    {
        var form = new MultipartFormDataContent();
        form.Add(new StringContent("rex"), "name");
        form.Add(new StringContent(part == "count" ? text : "3"), "count");
        form.Add(new StringContent(part == "kind" ? text : "scan"), "kind");
        form.Add(new StringContent("""{"title":"t","pages":7}""", Encoding.UTF8, "application/json"), "meta");
        form.Add(Png(), "picture", "p.png");

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/uploads", form)).StatusCode);
    }

    [Fact]
    public async Task RefusesJsonThatIsNotTheModel()
    {
        var form = new MultipartFormDataContent();
        form.Add(new StringContent("rex"), "name");
        form.Add(new StringContent("3"), "count");
        form.Add(new StringContent("scan"), "kind");
        form.Add(new StringContent("""{"title":5}""", Encoding.UTF8, "application/json"), "meta");
        form.Add(Png(), "picture", "p.png");

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/uploads", form)).StatusCode);
    }

    [Theory]
    [InlineData("code", "toolong")]
    [InlineData("level", "9")]
    [InlineData("level", "0")]
    public async Task RefusesAValueThatBreaksAConstraintOfThePart(string part, string text)
    {
        var response = await client.PostAsync("/uploads", Form(form => form.Add(new StringContent(text), part)));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(part, await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task RefusesTextThatIsNotInTheEncodingOfThePart()
    {
        var response = await client.PostAsync("/uploads", Form(form => form.Add(new StringContent("***"), "token")));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task RefusesAPropertyOfAPartThatBreaksAConstraint()
    {
        var response = await client.PostAsync(
            "/uploads", Form(meta: """{"title":"far too long a title","pages":7}"""));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("title", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task ReadsValuesThatMeetTheirConstraints()
    {
        var response = await client.PostAsync("/uploads", Form(form =>
        {
            form.Add(new StringContent("abcd"), "code");
            form.Add(new StringContent("5"), "level");
            form.Add(new StringContent("fast"), "mode");
        }));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.StartsWith("abcd/5/fast/", (await response.Content.ReadFromJsonAsync<Summary>())!.Checked);
    }

    [Theory]
    [InlineData("figure", """{"shape":"circle","label":"toolong"}""")]
    [InlineData("figure", """{"shape":"square","label":"toolong"}""")]
    [InlineData("labels", """[{"name":"ok"},{"name":"toolong"}]""")]
    public async Task RefusesAModelInAUnionOrListThatBreaksAConstraint(string part, string json)
    {
        var response = await client.PostAsync("/uploads", Form(form =>
            form.Add(new StringContent(json, Encoding.UTF8, "application/json"), part)));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(part, await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task ReadsAUnionAListAndANumberLiteral()
    {
        var response = await client.PostAsync("/uploads", Form(form =>
        {
            form.Add(new StringContent("""{"shape":"square","label":"ab"}""", Encoding.UTF8, "application/json"), "figure");
            form.Add(new StringContent("""[{"name":"a"},{"name":"b"}]""", Encoding.UTF8, "application/json"), "labels");
            form.Add(new StringContent("42"), "size");
        }));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var text = (await response.Content.ReadFromJsonAsync<Summary>())!.Checked;
        Assert.Contains("/42/", text);
        Assert.EndsWith("/2", text);
    }

    [Fact]
    public async Task RefusesAFileSentWithNoFilename()
    {
        // ASP.NET Core takes it for a field, and its text is not the bytes of a file.
        var form = Form(picture: false);
        var content = Png();
        form.Add(content, "picture");

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/uploads", form)).StatusCode);
    }

    [Fact]
    public async Task ReadsJsonSentAsAFileInItsCharacterSet()
    {
        var form = new MultipartFormDataContent();
        form.Add(new StringContent("rex"), "name");
        form.Add(new StringContent("3"), "count");
        form.Add(new StringContent("scan"), "kind");
        form.Add(Png(), "picture", "p.png");
        var meta = new ByteArrayContent(Encoding.Unicode.GetBytes("""{"title":"é","pages":2}"""));
        meta.Headers.ContentType = MediaTypeHeaderValue.Parse("application/json; charset=utf-16");
        form.Add(meta, "meta", "meta.json");

        var response = await client.PostAsync("/uploads", form);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal("é/2", (await response.Content.ReadFromJsonAsync<Summary>())!.Title);
    }

    [Theory]
    // No boundary at all, a body that ends inside a part, and text on a boundary line.
    [InlineData("garbage")]
    [InlineData("--abc\r\nContent-Disposition: form-data; name=\"name\"\r\n\r\nrex")]
    [InlineData("--abc\r\nContent-Disposition: form-data; name=\"name\"\r\n\r\nrex\r\n--abcJUNK\r\n")]
    [InlineData("--abcJUNK\r\nContent-Disposition: form-data; name=\"name\"\r\n\r\nrex\r\n--abc--\r\n")]
    public async Task RefusesABodyThatCannotBeRead(string body)
    {
        var content = new ByteArrayContent(Encoding.UTF8.GetBytes(body));
        content.Headers.TryAddWithoutValidation("Content-Type", "multipart/form-data; boundary=abc");

        var response = await client.PostAsync("/uploads", content);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(problem.TryGetProperty("errors", out _), problem.ToString());
    }

    [Fact]
    public async Task RefusesABodyThatIsNotMultipart()
    {
        var response = await client.PostAsJsonAsync("/uploads", new { name = "rex" });

        Assert.Equal(HttpStatusCode.UnsupportedMediaType, response.StatusCode);
    }
}

public class SmallBodyTests
{
    private sealed class Limited : MultipartTests
    {
        protected override long? MaxBodySize => 1000;
    }

    [Fact]
    public async Task RefusesABodyThatIsTooLargeAsTooLarge()
    {
        var tests = new Limited();
        await tests.InitializeAsync();
        try
        {
            Assert.Equal(HttpStatusCode.RequestEntityTooLarge, await tests.SendsAPictureOf(5000));
        }
        finally
        {
            await tests.DisposeAsync();
        }
    }
}
