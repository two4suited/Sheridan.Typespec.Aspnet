using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Xunit;

namespace Models.Tests;

public class ModelTests
{
    private static readonly JsonSerializerOptions Options = Setup();

    private static JsonSerializerOptions Setup()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        Serialization.JsonSetup.Configure(options);
        return options;
    }

    private const string Minimal = """
        {"id":"a","count":1,"nullable":null,"tags":[],"anything":{"x":1},"many":[{"y":[true]}],
         "made":"2026-01-02T03:04:05Z","part":{"code":"c"}}
        """;

    private static Widget Read(string json) => JsonSerializer.Deserialize<Widget>(json, Options)!;

    [Fact]
    public void ReadsRequiredPropertiesAndAppliesDefaults()
    {
        var widget = Read(Minimal);

        Assert.Equal("dial", widget.Name);
        Assert.Equal(1.5f, widget.Ratio);
        Assert.Equal(2.5m, widget.Price);
        Assert.True(widget.Enabled);
        Assert.Equal("widget", widget.Kind);
        Assert.Null(widget.Nullable);
        Assert.Null(widget.Seen);
        Assert.Equal(1, widget.Anything.GetProperty("x").GetInt32());
        Assert.True(widget.Many[0]["y"][0].GetBoolean());
    }

    [Theory]
    [InlineData("id")]
    [InlineData("nullable")]
    [InlineData("part")]
    public void RejectsAMissingRequiredProperty(string name)
    {
        using var document = JsonDocument.Parse(Minimal);
        var without = document.RootElement.EnumerateObject()
            .Where(p => p.Name != name).ToDictionary(p => p.Name, p => p.Value);

        Assert.Throws<JsonException>(() => Read(JsonSerializer.Serialize(without)));
    }

    [Fact]
    public void WritesWireNamesAndEncodings()
    {
        var moment = new DateTimeOffset(2026, 1, 2, 3, 4, 5, TimeSpan.Zero);
        var widget = Read(Minimal) with
        {
            Name = "n",
            Seen = [moment],
            Waits = [TimeSpan.FromSeconds(90)],
            Modified = moment,
            Big = 5,
            Scores = new() { ["a"] = 1 },
        };

        var json = JsonSerializer.Serialize(widget, Options);

        Assert.Contains("\"display_name\":\"n\"", json);
        Assert.Contains("\"made\":\"2026-01-02T03:04:05Z\"", json);
        Assert.Contains("\"seen\":[\"2026-01-02T03:04:05Z\"]", json);
        Assert.Contains("\"waits\":[\"PT1M30S\"]", json);
        Assert.Contains("\"modified\":\"Fri, 02 Jan 2026 03:04:05 GMT\"", json);
        Assert.Contains("\"big\":\"5\"", json);
        Assert.DoesNotContain("removed", json);

        var again = Read(json);
        Assert.Equal(widget.Waits, again.Waits);
        Assert.Equal(widget.Big, again.Big);
        Assert.Equal(widget.Seen, again.Seen);
    }

    [Fact]
    public void RequestShapesFollowVisibility()
    {
        Assert.Null(typeof(ItemCreate).GetProperty("Id"));
        Assert.NotNull(typeof(ItemCreate).GetProperty("Secret"));
        Assert.Null(typeof(Item).GetProperty("Secret"));
        Assert.NotNull(typeof(Item).GetProperty("Id"));
        // A posted read-only value is ignored, not applied.
        var posted = JsonSerializer.Deserialize<ItemCreate>("""{"id":"x","name":"n"}""", Options)!;
        Assert.DoesNotContain("\"id\"", JsonSerializer.Serialize(posted, Options));
    }

    [Fact]
    public void MergePatchTellsAbsentSetAndCleared()
    {
        T Read<T>(string json) => JsonSerializer.Deserialize<T>(json, Options)!;

        var empty = Read<ItemMergePatchUpdate>("{}");
        var change = Read<ItemMergePatchUpdate>(
            """{"name":"n","note":null,"due":"2026-01-02T03:04:05Z","until":null}""");

        Assert.False(empty.Name.IsSet);
        Assert.False(empty.Note.IsSet);
        Assert.Equal("{}", JsonSerializer.Serialize(empty, Options));
        Assert.Equal("n", change.Name.Value);
        Assert.True(change.Note.IsSet);
        Assert.Null(change.Note.Value);
        Assert.Equal(2026, change.Due.Value!.Value.Year);
        Assert.True(change.Until.IsSet);
        Assert.Null(change.Until.Value);
        Assert.Contains("\"until\":null", JsonSerializer.Serialize(change, Options));
        Assert.Throws<JsonException>(() => Read<ItemMergePatchUpdate>("""{"name":null}"""));

        const string stamps = """{"stamps":["2026-01-02T03:04:05Z"]}""";
        Assert.Equal(stamps, JsonSerializer.Serialize(Read<ItemMergePatchUpdate>(stamps), Options));
        Assert.Null(Read<ItemMergePatchUpdate>("""{"stamps":null}""").Stamps.Value);
    }

    [Fact]
    public void MatchesNamesExactlyAndRefusesNumbersAsText()
    {
        Assert.Throws<JsonException>(() => Read(Minimal.Replace("\"id\"", "\"Id\"")));
        Assert.Throws<JsonException>(() => Read(Minimal.Replace("\"count\":1", "\"count\":\"1\"")));
        Read(Minimal.Replace("\"id\"", "\"extra\":true,\"id\""));
    }

    [Fact]
    public void AppliesToBothServerStyles()
    {
        var services = new ServiceCollection();
        Serialization.JsonSetup.AddGeneratedJson(services);
        using var provider = services.BuildServiceProvider();

        var http = provider.GetRequiredService<IOptions<Microsoft.AspNetCore.Http.Json.JsonOptions>>();
        var mvc = provider.GetRequiredService<IOptions<Microsoft.AspNetCore.Mvc.JsonOptions>>();

        foreach (var options in new[] { http.Value.SerializerOptions, mvc.Value.JsonSerializerOptions })
        {
            Assert.Same(JsonNamingPolicy.CamelCase, options.PropertyNamingPolicy);
            Assert.False(options.PropertyNameCaseInsensitive);
            Assert.Equal(JsonNumberHandling.Strict, options.NumberHandling);
            Assert.True(options.AllowOutOfOrderMetadataProperties);
            Assert.Equal(JsonUnmappedMemberHandling.Skip, options.UnmappedMemberHandling);
        }
    }

    [Fact]
    public void LeavesOutEmptyOptionalsButWritesRequiredNulls()
    {
        var json = JsonSerializer.Serialize(Read(Minimal), Options);

        Assert.Contains("\"nullable\":null", json);
        Assert.DoesNotContain("\"seen\"", json);
    }

    [Fact]
    public void KeepsAdditionalProperties()
    {
        var bag = JsonSerializer.Deserialize<Bag>("{\"fixed\":\"f\",\"more\":2}", Options)!;

        Assert.Equal(2, bag.AdditionalProperties!["more"].GetInt32());
        Assert.Contains("\"more\":2", JsonSerializer.Serialize(bag, Options));
    }

    [Fact]
    public void InheritsAndInstantiatesTemplates()
    {
        Base derived = new Derived { Id = "a", Id2 = 2 };
        var page = new PageWidget { Items = [Read(Minimal)] };

        Assert.Equal("a", derived.Id);
        Assert.Single(page.Items);
    }
}
