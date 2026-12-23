using System.Text.Json;
using System.Text.Json.Serialization;
using Xunit;

namespace Unions.Tests;

public class ChoiceTests
{
    private static readonly JsonSerializerOptions Options = Setup();

    private static JsonSerializerOptions Setup()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        Serialization.JsonSetup.Configure(options);
        return options;
    }

    private static T Read<T>(string json) => JsonSerializer.Deserialize<T>(json, Options)!;

    private static string Write<T>(T value) => JsonSerializer.Serialize(value, Options);

    private const string Minimal = """{"size":"xl","choice":"off","maybe":null}""";

    [Fact]
    public void EnumsUseTheSpecValuesAndDefaults()
    {
        var holder = Read<Holder>(Minimal);

        Assert.Equal(Color.DarkRed, holder.Color);
        Assert.Equal(Color.Red, holder.Fixed);
        Assert.Equal(Priority.High, holder.Priority);
        Assert.Equal("xl", holder.Size.Value);
        Assert.Equal("\"s\"", Write(Size.Small));
        Assert.Equal("\"dark-red\"", Write(Color.DarkRed));
        Assert.Equal("10", Write(Priority.High));
    }

    [Fact]
    public void ReadsAndWritesEnumsAsDictionaryKeys()
    {
        const string json = """{"dark-red":1}""";

        var counts = Read<Dictionary<Color, int>>(json);

        Assert.Equal(1, counts[Color.DarkRed]);
        Assert.Equal(json, Write(counts));
        Assert.Throws<JsonException>(() => Write((Color)7));
    }

    [Theory]
    [InlineData(typeof(Color), "\"blue\"")]
    [InlineData(typeof(Color), "0")]
    [InlineData(typeof(Color), "\"red\"")]
    [InlineData(typeof(Color), "\"Red,dark-red\"")]
    [InlineData(typeof(Color), "\" Red\"")]
    [InlineData(typeof(Color), "\"Red \"")]
    [InlineData(typeof(Color), "\"DarkRed\"")]
    [InlineData(typeof(Color), "null")]
    [InlineData(typeof(Dictionary<Color, int>), "{\"Red,dark-red\":1}")]
    [InlineData(typeof(Priority), "2")]
    [InlineData(typeof(Priority), "\"1\"")]
    [InlineData(typeof(Size), "1")]
    [InlineData(typeof(Animal), "{}")]
    [InlineData(typeof(Wrapped), """{"kind":"emu","value":"x"}""")]
    [InlineData(typeof(Wrapped), "[]")]
    [InlineData(typeof(Inline), """{"bark":"x"}""")]
    public void RefusesValuesOutsideTheSpec(Type type, string json) =>
        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize(json, type, Options));

    [Theory]
    [InlineData(typeof(Freight), """{"kind":"parcel","value":{"weight":1}}""")]
    [InlineData(typeof(Freight), """{"kind":"crate","value":{"slats":2,"weight":1}}""")]
    [InlineData(typeof(Freight), """{"kind":"pallet","value":{"stacked":true,"slats":2,"weight":1}}""")]
    [InlineData(typeof(Freight), """{"kind":"parcels","value":[{"weight":1}]}""")]
    [InlineData(typeof(Freight), """{"kind":"crates","value":[{"slats":2,"weight":1}]}""")]
    [InlineData(typeof(Loose), """{"kind":"parcel","weight":1}""")]
    [InlineData(typeof(Loose), """{"kind":"crate","slats":2,"weight":1}""")]
    public void UnionsOfAModelAndItsSubtypeKeepTheirCase(Type type, string json) =>
        Assert.Equal(json, JsonSerializer.Serialize(JsonSerializer.Deserialize(json, type, Options), type, Options));

    [Fact]
    public void UnionsReadAndWriteTheirCases()
    {
        Assert.IsType<Cat>(Read<Animal>("""{"lives":9}""").Value);
        Assert.Equal("""{"bark":"b"}""", Write(new Animal(new Dog { Bark = "b" })));
        Assert.Equal(3, Read<Id>("3").Value);
        Assert.Equal("\"a\"", Write(new Id("a")));
    }

    [Fact]
    public void DiscriminatedUnionsFollowTheirEnvelope()
    {
        const string wrapped = """{"kind":"text","value":"hi"}""";
        const string inline = """{"type":"cat","lives":2}""";

        Assert.Equal("hi", Read<Wrapped>(wrapped).Value);
        Assert.Equal(wrapped, Write(new Wrapped("hi")));
        Assert.Equal(2, Assert.IsType<Cat>(Read<Inline>("""{"lives":2,"type":"cat"}""").Value).Lives);
        Assert.Equal(inline, Write(new Inline(new Cat { Lives = 2 })));
    }

    [Fact]
    public void HandlesDeeperHierarchiesInheritedMarksAndAspNetDefaults()
    {
        Assert.IsType<Fox>(Read<Animalia>("""{"kind":"fox","fur":true}"""));
        Assert.IsType<Round>(Read<Shape>("""{"type":"round","kind":"k"}"""));
        Assert.IsType<Barker>(Read<Beast>("""{"id":"1","bark":"w"}""").Value);
        Assert.Equal("Value", Read<Holder>(Minimal).Open.Value);

        var web = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        Assert.Equal("7", JsonSerializer.Deserialize<Id>("\"7\"", web).Value);
        Assert.Equal(7, JsonSerializer.Deserialize<Id>("7", web).Value);
    }

    [Fact]
    public void KeepsTheDiscriminatorOutOfTheAdditionalPropertiesOfACase()
    {
        const string json = """{"type":"note","text":"t","mood":"m"}""";

        var inline = Read<Inline>(json);

        var note = Assert.IsType<Note>(inline.Value);
        Assert.Equal(["mood"], note.AdditionalProperties!.Keys);
        Assert.Equal(json, Write(inline));
    }

    [Fact]
    public void KeepsTheDiscriminatorOutOfTheAdditionalPropertiesOfADerivedModel()
    {
        const string json = """{"type":"tally","sort":"sum","a":1}""";

        var inline = Read<Inline>(json);

        var sum = Assert.IsType<Sum>(inline.Value);
        Assert.Equal(["a"], sum.AdditionalProperties!.Keys);
        Assert.Equal(json, Write(inline));
    }

    [Fact]
    public void DiscriminatedModelsKeepTheirType()
    {
        const string json = """{"kind":"hound","tricks":1,"name":"n"}""";

        var pet = Read<Pet>("""{"name":"n","tricks":1,"kind":"hound"}""");

        Assert.IsType<Hound>(pet);
        Assert.Equal("hound", pet.Kind);
        Assert.Equal(json, Write(pet));
        Assert.Equal(json, Write((Hound)pet));
        Assert.Throws<JsonException>(() => Read<Pet>("""{"kind":"emu","name":"n"}"""));
    }

    [Fact]
    public void ReadsRequestCopiesWithoutWhatARequestHides()
    {
        const string json =
            "{\"vehicle\":{\"sails\":2,\"id\":\"x\"},\"machines\":[{\"type\":\"lathe\",\"hours\":9}]}";

        var garage = JsonSerializer.Deserialize<GarageCreate>(json, Options)!;

        Assert.IsType<LatheCreate>(garage.Machines[0]);
        Assert.Equal(
            "{\"vehicle\":{\"sails\":2},\"machines\":[{\"type\":\"lathe\"}]}",
            JsonSerializer.Serialize(garage, Options));
    }
}
