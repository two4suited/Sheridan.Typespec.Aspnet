using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Xunit;

namespace Validation_Sample.Tests;

public class ConstraintTests
{
    private static string[] Invalid<T>(string json)
    {
        var value = JsonSerializer.Deserialize<T>(json, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        var results = new List<ValidationResult>();
        Validator.TryValidateObject(value, new ValidationContext(value), results, true);
        return results.SelectMany(result => result.MemberNames).Distinct().ToArray();
    }

    [Theory]
    [InlineData("""{"code":"a"}""", "Code")]
    [InlineData("""{"code":"abcde"}""", "Code")]
    [InlineData("""{"word":"Abc"}""", "Word")]
    [InlineData("""{"id":"nope"}""", "Id")]
    [InlineData("""{"mail":"nope"}""", "Mail")]
    [InlineData("""{"count":0}""", "Count")]
    [InlineData("""{"count":11}""", "Count")]
    [InlineData("""{"ratio":0}""", "Ratio")]
    [InlineData("""{"ratio":1}""", "Ratio")]
    [InlineData("""{"big":9007199254740994}""", "Big")]
    [InlineData("""{"tags":[]}""", "Tags")]
    [InlineData("""{"few":["a","b","c"]}""", "Few")]
    [InlineData("""{"exact":"a\n"}""", "Exact")]
    [InlineData("""{"digits":"١٢"}""", "Digits")]
    [InlineData("""{"single":0.2}""", "Single")]
    public void ReportsEachBrokenConstraint(string extra, string member)
    {
        var json = $"{{\"required\":\"r\",{extra[1..]}";

        Assert.Equal([member], Invalid<Thing>(json));
    }

    [Fact]
    public void AcceptsValuesAtTheLimitsAndMissingOnes()
    {
        Assert.Empty(Invalid<Thing>(
            """{"required":"","code":"ab","word":"abc","count":10,"ratio":0.5,"big":9007199254740993,"tags":["t"],"few":["a","b"]}"""));
        Assert.Empty(Invalid<Thing>("""{"required":"r","code":"😀😀😀😀"}"""));
        Assert.Empty(Invalid<Thing>("""{"required":"r"}"""));
    }

    [Fact]
    public void ComparesFloatsAsFloatsAndRequiresModels()
    {
        Assert.Empty(Invalid<Thing>("""{"required":"r","single":0.1,"exact":"a","digits":"12"}"""));
        Assert.Equal(["Inner"], Invalid<Owner>("""{"inner":null}"""));
        Assert.Equal(["Nul"], Invalid<ThingMergePatchUpdate>("""{"nul":"a"}"""));
    }

    [Fact]
    public void RefusesNullForARequiredReference() =>
        Assert.Equal(["Required"], Invalid<Thing>("""{"required":null}"""));

    [Fact]
    public void AcceptsNullForARequiredValueThatMayBeNull()
    {
        Assert.Empty(Invalid<Nullables>("""{"note":null,"list":null,"inner":null}"""));
        Assert.Equal(["Note"], Invalid<Nullables>("""{"note":"a","list":null,"inner":null}"""));
        Assert.Throws<JsonException>(() => Invalid<Nullables>("""{"note":null,"list":null}"""));
    }

    [Theory]
    [InlineData("abcé", true)]
    [InlineData("a1", false)]
    public void ReadsACategoryByItsLongName(string word, bool valid) =>
        Assert.Equal(
            valid ? [] : ["Word"],
            Invalid<Nullables>($"{{\"note\":null,\"list\":null,\"inner\":null,\"word\":\"{word}\"}}"));

    [Fact]
    public void JudgesNothingByAPatternThatDotNetCannotRead() =>
        Assert.True(new Validation_Sample.Validation.PatternAttribute("[a-\\d]").IsValid("b"));

    [Fact]
    public void ChecksOnlyWhatAMergePatchSends()
    {
        Assert.Empty(Invalid<ThingMergePatchUpdate>("{}"));
        Assert.Empty(Invalid<ThingMergePatchUpdate>("""{"count":null}"""));
        Assert.Equal(["Count"], Invalid<ThingMergePatchUpdate>("""{"count":11}"""));
    }
}
