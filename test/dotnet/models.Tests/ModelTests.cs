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
    public void ReadsADiscriminatedModelThatNoneDerivesFrom()
    {
        const string json = """{"kind":"salmon","size":10}""";

        var fish = JsonSerializer.Deserialize<Fish>(json, Options)!;

        Assert.Equal("salmon", fish.Kind);
        Assert.Equal(json, JsonSerializer.Serialize(fish, Options));
    }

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
    public void MergePatchOfADiscriminatedModelReadsEachDerivedModel()
    {
        T Read<T>(string json) => JsonSerializer.Deserialize<T>(json, Options)!;

        var dog = Assert.IsType<DogMergePatchUpdate>(
            Read<PetMergePatchUpdate>("""{"kind":"dog","name":"rex","bark":null}"""));
        var cat = Assert.IsType<CatMergePatchUpdate>(Read<PetMergePatchUpdate>("""{"kind":"cat"}"""));

        Assert.Equal("rex", dog.Name.Value);
        Assert.True(dog.Bark.IsSet);
        Assert.Null(dog.Bark.Value);
        Assert.False(dog.Age.IsSet);
        Assert.False(cat.Lives.IsSet);
        Assert.False(cat.Name.IsSet);
        Assert.Equal("""{"kind":"dog","bark":null,"name":"rex"}""", JsonSerializer.Serialize(dog, Options));
        Assert.Throws<JsonException>(() => Read<PetMergePatchUpdate>("""{"kind":"dog","age":null}"""));
        Assert.ThrowsAny<NotSupportedException>(() => Read<PetMergePatchUpdate>("""{"name":"x"}"""));
    }

    [Fact]
    public void MergePatchOfAModelHoldingADiscriminatedModelReadsItsCase()
    {
        var owner = JsonSerializer.Deserialize<OwnerMergePatchUpdate>(
            """{"pet":{"kind":"cat","lives":9}}""", Options)!;

        Assert.Equal(9, Assert.IsType<CatMergePatchUpdate>(owner.Pet.Value).Lives.Value);
    }

    [Fact]
    public void MergePatchOfAModelHoldingAListOfADiscriminatedModelReadsEachCaseWhole()
    {
        T Read<T>(string json) => JsonSerializer.Deserialize<T>(json, Options)!;

        var kennel = Read<KennelMergePatchUpdate>(
            """{"pets":[{"kind":"dog","name":"rex","age":3},{"kind":"cat","name":"tom","lives":9}]}""");

        var pets = kennel.Pets.Value!;
        Assert.Equal(3, Assert.IsType<DogMergePatchUpdateReplaceOnly>(pets[0]).Age);
        Assert.Equal(9, Assert.IsType<CatMergePatchUpdateReplaceOnly>(pets[1]).Lives);
        // The list is replaced whole, so a case needs what a create needs.
        Assert.Throws<JsonException>(() => Read<KennelMergePatchUpdate>("""{"pets":[{"kind":"dog","name":"rex"}]}"""));
        Assert.Null(Read<KennelMergePatchUpdate>("""{"pets":null}""").Pets.Value);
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

    [Fact]
    public void EncodesNestedNullableAndDictionaryItems()
    {
        const string json =
            "{\"matrix\":[[\"PT1M\"],[]],\"maybe\":[\"2026-01-02T03:04:05Z\",null]," +
            "\"tokens\":[\"-_8\",null],\"byDay\":{\"a\":\"2026-01-02T03:04:05Z\"}," +
            "\"waits\":{\"b\":[\"PT2S\"]},\"later\":[{\"c\":null}]," +
            "\"bigs\":[[\"9007199254740993\"]],\"counts\":{\"d\":\"5\"},\"small\":[1,255],\"grid\":[[2]]}";

        var value = JsonSerializer.Deserialize<Encoded>(json, Options)!;

        Assert.Equal(TimeSpan.FromMinutes(1), value.Matrix[0][0]);
        Assert.Null(value.Maybe[1]);
        Assert.Equal(new byte[] { 0xfb, 0xff }, value.Tokens[0]);
        Assert.Equal(TimeSpan.FromSeconds(2), value.Waits["b"][0]);
        Assert.Equal(9007199254740993, value.Bigs[0][0]);
        Assert.Equal(json, JsonSerializer.Serialize(value, Options));
    }

    [Theory]
    [InlineData("\"matrix\":[[60]]")]
    [InlineData("\"bigs\":[[\"1.5\"]]")]
    [InlineData("\"bigs\":[[null]]")]
    [InlineData("\"counts\":{\"a\":\"x\"}")]
    [InlineData("\"bigs\":[[\"1e3\"]]")]
    [InlineData("\"small\":\"AQI=\"")]
    [InlineData("\"byDay\":{\"a\":\"tomorrow\"}")]
    [InlineData("\"waits\":{\"b\":null,\"c\":[null]}")]
    public void RefusesABadEncodedItem(string property)
    {
        var json = "{\"matrix\":[],\"maybe\":[],\"tokens\":[],\"byDay\":{},\"waits\":{}," +
            "\"later\":[],\"bigs\":[],\"counts\":{},\"small\":[],\"grid\":[]," +
            property + "}";

        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<Encoded>(json, Options));
    }

    [Fact]
    public void TypesAdditionalProperties()
    {
        const string json = "{\"other\":1,\"label\":\"l\",\"a\":2,\"b\":3}";

        var totals = JsonSerializer.Deserialize<MoreTotals>(json, Options)!;

        Assert.Equal(5, totals.AdditionalProperties.Values.Sum());
        Assert.Equal(json, JsonSerializer.Serialize(totals, Options));
        Assert.Throws<JsonException>(() =>
            JsonSerializer.Deserialize<Totals>("{\"label\":\"l\",\"a\":\"2\"}", Options));
    }

    [Fact]
    public void EncodesAdditionalProperties()
    {
        var moments = new Moments
        {
            Label = "l",
            AdditionalProperties = new() { ["a"] = new(2026, 1, 2, 3, 4, 5, TimeSpan.Zero) },
        };

        var json = JsonSerializer.Serialize(moments, Options);

        Assert.Equal("{\"label\":\"l\",\"a\":\"2026-01-02T03:04:05Z\"}", json);
        var read = JsonSerializer.Deserialize<Moments>(json, Options)!;
        Assert.Equal(moments.AdditionalProperties, read.AdditionalProperties);
        Assert.Throws<JsonException>(() =>
            JsonSerializer.Deserialize<Moments>("{\"label\":\"l\",\"a\":\"soon\"}", Options));
    }

    [Fact]
    public void ReadsModelsAsAdditionalProperties()
    {
        const string json = "{\"label\":\"l\",\"a\":{\"value\":\"v\"}}";

        var parts = JsonSerializer.Deserialize<Parts>(json, Options)!;

        Assert.Equal("v", parts.AdditionalProperties["a"].Value);
        Assert.Equal(json, JsonSerializer.Serialize(parts, Options));
    }

    [Fact]
    public void EncodesNumbersEverywhere()
    {
        const string codes = "{\"label\":\"l\",\"a\":\"9007199254740993\"}";
        var read = JsonSerializer.Deserialize<Codes>(codes, Options)!;
        Assert.Equal(9007199254740993, read.AdditionalProperties["a"]);
        Assert.Equal(codes, JsonSerializer.Serialize(read, Options));

        const string patch = "{\"big\":\"7\",\"bigs\":[\"8\"],\"small\":[9]}";
        var changed = JsonSerializer.Deserialize<EncodedPatchMergePatchUpdate>(patch, Options)!;
        Assert.Equal(7, changed.Big.Value);
        Assert.Equal(patch, JsonSerializer.Serialize(changed, Options));
    }

    [Fact]
    public void KeepsAdditionalPropertiesInARequestShape()
    {
        var request = JsonSerializer.Deserialize<LabelledCreate>("{\"name\":\"n\",\"z\":3}", Options)!;

        Assert.Equal(3, request.AdditionalProperties["z"]);
    }

    [Theory]
    [InlineData("{\"label\":\"l\",\"a\":\"x\"}")]
    [InlineData("{\"label\":\"l\",\"a\":null}")]
    public void NamesTheAdditionalPropertyThatIsWrong(string json)
    {
        var error = Assert.Throws<JsonException>(
            () => JsonSerializer.Deserialize<Totals>(json, Options));

        Assert.Equal("$.a", error.Path);
    }

    [Fact]
    public void RefusesANullModelAsAnAdditionalProperty()
    {
        Assert.Throws<JsonException>(() =>
            JsonSerializer.Deserialize<Parts>("{\"label\":\"l\",\"a\":null}", Options));
    }

    [Fact]
    public void OverridesARedeclaredProperty()
    {
        const string json = "{\"kind\":\"narrow\"}";

        var value = JsonSerializer.Deserialize<Narrowest>(json, Options)!;
        Named asBase = value;

        Assert.Equal("narrow", asBase.Kind);
        Assert.Equal("m", asBase.Note);
        Assert.Equal("{\"kind\":\"narrow\",\"note\":\"m\"}", JsonSerializer.Serialize(value, Options));
        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<Narrowest>("{}", Options));
    }

    [Fact]
    public void PrintsNoSecretOfARecordOrOfOneDerivedFromIt()
    {
        var admin = new Admin { User = "u", Password = "hunter2", Recovery = "again", Key = "k3y" };

        var printed = admin.ToString();

        Assert.DoesNotContain("hunter2", printed);
        Assert.DoesNotContain("again", printed);
        Assert.DoesNotContain("k3y", printed);
        Assert.StartsWith("Admin { User = u, Password = ***, Recovery = ***, Pin = , Roles = ", printed);
        Assert.Contains("Key = ***", printed);
    }

    [Fact]
    public void GivesAMissingPropertyItsDefault()
    {
        var account = JsonSerializer.Deserialize<Account>(
            """{"user":"u","password":"p"}""", JsonSerializerOptions.Web)!;

        Assert.Equal(["reader"], account.Roles);
        Assert.Equal(new DateOnly(2024, 1, 1), account.Since);
        Assert.Equal(new TimeOnly(10, 11, 12), account.At);
        Assert.Equal(new DateTimeOffset(2024, 1, 1, 0, 0, 0, TimeSpan.Zero), account.Made);
        Assert.Equal(TimeSpan.FromHours(1), account.Wait);
    }

    [Fact]
    public void PrintsNoSecretOfThePartsOfABody()
    {
        var printed = new WidgetsSignInParts { User = "u", Password = "hunter2" }.ToString();

        Assert.Equal("WidgetsSignInParts { User = u, Password = *** }", printed);
        Assert.Equal(
            "Ok { Body = u, Token = *** }", new WidgetsSignInResult.Ok("u", "t0ken").ToString());
    }
}
