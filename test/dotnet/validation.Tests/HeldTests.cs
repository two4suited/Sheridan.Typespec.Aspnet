using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Xunit;

namespace Validation_Sample.Tests;

/// <summary>Constraints on list items, and on the values of dictionaries and unions.</summary>
[Collection("Calls")]
public class HeldTests(Server server) : IClassFixture<Server>
{
    private async Task Refuses(HttpRequestMessage request, string errors)
    {
        var before = Counter.Calls;
        using var response = await server.Client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();

        Assert.True(response.StatusCode == HttpStatusCode.BadRequest, $"{response.StatusCode}: {text}");
        var found = JsonNode.Parse(text)!["errors"];
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(errors), found), found?.ToJsonString() ?? text);
        Assert.Equal(before, Counter.Calls);
    }

    private async Task Accepts(HttpRequestMessage request)
    {
        using var response = await server.Client.SendAsync(request);

        // The service was reached, and has no implementation.
        Assert.True(
            response.StatusCode == HttpStatusCode.NotImplemented,
            $"{response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
    }

    private static HttpRequestMessage Send(
        string path, string body, string type = "application/json", string method = "POST") =>
        new(new HttpMethod(method), path) { Content = new StringContent(body, Encoding.UTF8, type) };

    private static HttpRequestMessage Get(string path, params (string Name, string Value)[] headers)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, path);
        foreach (var (name, value) in headers)
        {
            request.Headers.Add(name, value);
        }

        return request;
    }

    [Theory]
    [InlineData(
        """{"tags":["ok","abc"]}""",
        """{"Tags":["The Tags field has the wrong length. At: Tags[1]."]}""")]
    [InlineData(
        """{"tags":["A","ok","B"]}""",
        """{"Tags":["Lower case only. At: Tags[0], Tags[2]."]}""")]
    [InlineData(
        """{"pairs":[["a"],["a","b","c"]]}""",
        """{"Pairs":["The Pairs field has the wrong number of items. At: Pairs[1]."]}""")]
    [InlineData(
        """{"pairs":[["abc"]]}""",
        """{"Pairs":["The Pairs field has the wrong length. At: Pairs[0][0]."]}""")]
    [InlineData(
        """{"scores":{"a":5,"b":6}}""",
        """{"Scores":["The Scores field is out of range. At: Scores[b]."]}""")]
    [InlineData(
        """{"deep":[{"k":["a","abc"]}]}""",
        """{"Deep":["The Deep field has the wrong length. At: Deep[0][k][1]."]}""")]
    [InlineData(
        """{"keys":["nope"]}""",
        """{"Keys":["The Keys field is not a UUID. At: Keys[0]."]}""")]
    [InlineData(
        """{"mark":"abc"}""",
        """{"Mark":["The Mark field has the wrong length."]}""")]
    [InlineData(
        """{"mark":6}""",
        """{"Mark":["The Mark field is out of range."]}""")]
    [InlineData(
        """{"marks":["ok",5,6]}""",
        """{"Marks":["The Marks field is out of range. At: Marks[2]."]}""")]
    [InlineData(
        """{"amount":{"kind":"score","value":6}}""",
        """{"Amount":["The Amount field is out of range."]}""")]
    [InlineData(
        """{"amount":{"kind":"total","value":51}}""",
        """{"Amount":["The Amount field is out of range."]}""")]
    [InlineData(
        """{"named":{"k":{"name":"abc","tags":["abc"]}}}""",
        """{"Named":["The Name field has the wrong length. At: Named[k].Name. The Tags field has the wrong length. At: Named[k].Tags[0]."]}""")]
    [InlineData(
        """{"grid":[[{"name":"a"},{"name":"abc"}]]}""",
        """{"Grid":["The Name field has the wrong length. At: Grid[0][1].Name."]}""")]
    // ASP.NET Core looks inside a union of models itself.
    [InlineData(
        """{"choice":{"name":"abc"}}""",
        """{"Choice.Value.Name":["The Name field has the wrong length."]}""")]
    [InlineData(
        """{"choice":6}""",
        """{"Choice":["The Choice field is out of range."]}""")]
    [InlineData(
        """{"choices":{"k":{"name":"abc"},"n":6}}""",
        """{"Choices":["The Choices field is out of range. At: Choices[n].","The Name field has the wrong length. At: Choices[k].Name."]}""")]
    [InlineData(
        """{"rows":[[{"name":"abc"}]]}""",
        """{"Rows":["The Name field has the wrong length. At: Rows[0][0].Name."]}""")]
    [InlineData(
        """{"maybe":{"a":null,"b":"abc"}}""",
        """{"Maybe":["The Maybe field has the wrong length. At: Maybe[b]."]}""")]
    public Task RefusesABrokenHeldValue(string body, string errors) =>
        Refuses(Send("/held", body), errors);

    [Fact]
    public Task ListsEverythingABodyBreaks() => Refuses(
        Send("/held", """{"tags":["abc"],"scores":{"a":6},"named":{"k":{"name":"abc"}}}"""),
        """{"Tags":["The Tags field has the wrong length. At: Tags[0]."],"Scores":["The Scores field is out of range. At: Scores[a]."],"Named":["The Name field has the wrong length. At: Named[k].Name."]}""");

    [Fact]
    public Task NamesNoMoreThanTenPlaces()
    {
        var scores = string.Join(",", Enumerable.Range(0, 30).Select(index => $"\"{index}\":6"));
        var places = string.Join(", ", Enumerable.Range(0, 10).Select(index => $"Scores[{index}]"));

        return Refuses(
            Send("/held", "{\"scores\":{" + scores + "}}"),
            "{\"Scores\":[\"The Scores field is out of range. At: " + places + ", and more.\"]}");
    }

    [Fact]
    public Task AcceptsHeldValuesAtTheLimits() => Accepts(Send(
        "/held",
        """
        {"tags":["ab"],"pairs":[["a","b"]],"scores":{"a":5},"deep":[{"k":["ab"]}],
         "keys":["3f2504e0-4f89-11d3-9a0c-0305e82c3301"],"mark":"ab","marks":[5,"a"],
         "amount":{"kind":"total","value":50},"named":{"k":{"name":"ab"}},"grid":[[{"name":"a"}]],
         "choice":5,"choices":{"k":{"name":"a"}},"rows":3,"maybe":{"a":null}}
        """));

    [Theory]
    [InlineData("/held", """{"tags":["ab",null]}""", "Tags", "Tags[1]")]
    [InlineData("/held", """{"pairs":[null]}""", "Pairs", "Pairs[0]")]
    [InlineData("/held", """{"pairs":[["a",null]]}""", "Pairs", "Pairs[0][1]")]
    [InlineData("/held", """{"deep":[{"k":null}]}""", "Deep", "Deep[0][k]")]
    [InlineData("/held", """{"keys":[null]}""", "Keys", "Keys[0]")]
    [InlineData("/held", """{"marks":["a",null]}""", "Marks", "Marks[1]")]
    [InlineData("/held", """{"named":{"k":null}}""", "Named", "Named[k]")]
    [InlineData("/held", """{"grid":[[null]]}""", "Grid", "Grid[0][0]")]
    [InlineData("/held", """{"choices":{"k":null}}""", "Choices", "Choices[k]")]
    [InlineData("/held", """{"rows":[[null]]}""", "Rows", "Rows[0][0]")]
    [InlineData("/held/tags", """["a",null]""", "tags", "tags[1]")]
    [InlineData("/held/named", """{"k":null}""", "named", "named[k]")]
    [InlineData("/held/grid", """[null]""", "grid", "grid[0]")]
    public Task RefusesAHeldNull(string path, string body, string name, string place) => Refuses(
        Send(path, body),
        $$"""{"{{name}}":["The {{name}} field must not hold null. At: {{place}}."]}""");

    // In a merge patch, null removes a value from a dictionary.
    [Theory]
    [InlineData("""{"named":{"k":null}}""", false)]
    [InlineData("""{"choices":{"k":null}}""", false)]
    [InlineData("""{"deep":[{"k":null}]}""", true)]
    [InlineData("""{"marks":[null]}""", true)]
    public async Task RefusesANullInAPatchOnlyWhereItRemovesNothing(string body, bool refused)
    {
        using var response = await server.Client.SendAsync(
            Send("/held", body, "application/merge-patch+json", "PATCH"));

        Assert.Equal(
            refused ? HttpStatusCode.BadRequest : HttpStatusCode.NotImplemented,
            response.StatusCode);
    }

    // Refused as the JSON is read, so with no errors to list.
    [Fact]
    public async Task RefusesANullThatAModelDoesNotName()
    {
        using var response = await server.Client.SendAsync(
            Send("/held/entries", """{"id":"i","a":null}"""));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Theory]
    [InlineData("""{"scores":{"a":null}}""")]
    [InlineData("""{"scores":null,"tags":null,"named":null}""")]
    [InlineData("""{"maybe":{"a":null}}""")]
    public async Task DoesNotCallANullElsewhereHeld(string body)
    {
        using var response = await server.Client.SendAsync(Send("/held", body));

        Assert.DoesNotContain("must not hold null", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("""{"tags":["abc"]}""", "Tags")]
    [InlineData("""{"scores":{"a":6}}""", "Scores")]
    [InlineData("""{"named":{"k":{"name":"abc"}}}""", "Named")]
    [InlineData("""{"mark":6}""", "Mark")]
    [InlineData("""{"grid":[[{"name":"abc"}]]}""", "Grid")]
    [InlineData("""{"choice":{"name":"abc"}}""", "Choice")]
    [InlineData("""{"solo":{"letter":"ab"}}""", "Solo")]
    [InlineData("""{"marks":[6]}""", "Marks")]
    [InlineData("""{"deep":[{"k":["abc"]}]}""", "Deep")]
    [InlineData("""{"tags":[null]}""", "Tags")]
    [InlineData("""{"grid":[[null]]}""", "Grid")]
    public async Task RefusesABrokenHeldValueOfAPatch(string body, string name)
    {
        using var response = await server.Client.SendAsync(
            Send("/held", body, "application/merge-patch+json", "PATCH"));
        var problem = JsonNode.Parse(await response.Content.ReadAsStringAsync())!;

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var error = Assert.Single(problem["errors"]!.AsObject());
        Assert.StartsWith(name, error.Key);
    }

    [Theory]
    [InlineData(
        "/held/extras", """{"id":"i","a":6}""",
        """{"AdditionalProperties":["The AdditionalProperties field is out of range. At: AdditionalProperties[a]."]}""")]
    [InlineData(
        "/held/entries", """{"id":"i","a":{"name":"abc"}}""",
        """{"AdditionalProperties":["The Name field has the wrong length. At: AdditionalProperties[a].Name."]}""")]
    [InlineData(
        "/held/tags", """["a","abc","b"]""",
        """{"tags":["The tags field has the wrong number of items.","The tags field has the wrong length. At: tags[1]."]}""")]
    [InlineData(
        "/held/named", """{"k":{"name":"abc"}}""",
        """{"named":["The Name field has the wrong length. At: named[k].Name."]}""")]
    [InlineData(
        "/held/grid", """[[{"name":"abc"}]]""",
        """{"grid":["The Name field has the wrong length. At: grid[0][0].Name."]}""")]
    [InlineData("/held/mark", "6", """{"mark":["The mark field is out of range."]}""")]
    [InlineData(
        "/held/solo", """{"letter":"ab"}""",
        """{"Value.Letter":["The Letter field has the wrong length."]}""")]
    [InlineData(
        "/held/loose", """{"a":6}""",
        """{"AdditionalProperties":["The AdditionalProperties field is out of range. At: AdditionalProperties[a]."]}""")]
    // ASP.NET Core says where a model is, and what it does not name is told of there.
    [InlineData(
        "/held/keeper", """{"loose":{"id":1,"a":6},"solo":{"letter":"ab"}}""",
        """{"Solo.Value.Letter":["The Letter field has the wrong length."],"Loose.AdditionalProperties":["The AdditionalProperties field is out of range. At: AdditionalProperties[a]."]}""")]
    public Task RefusesABrokenAdditionalValueOrBody(string path, string body, string errors) =>
        Refuses(Send(path, body), errors);

    [Theory]
    [InlineData(
        "/held/derived", """{"id":"i","a":6}""",
        """{"AdditionalProperties":["The AdditionalProperties field is out of range. At: AdditionalProperties[a]."]}""")]
    [InlineData(
        "/held/derived", """{"id":"i","note":3,"a":6}""",
        """{"Note":["The Note field is out of range."],"AdditionalProperties":["The AdditionalProperties field is out of range. At: AdditionalProperties[a]."]}""")]
    [InlineData(
        "/held/deriving", """{"one":{"id":"i","a":6},"items":[{"id":"i"},{"id":"i","b":6}]}""",
        """{"One.AdditionalProperties":["The AdditionalProperties field is out of range. At: AdditionalProperties[a]."],"Items[1].AdditionalProperties":["The AdditionalProperties field is out of range. At: AdditionalProperties[b]."]}""")]
    public Task RefusesABrokenAdditionalValueOfADerivedModel(string path, string body, string errors) =>
        Refuses(Send(path, body), errors);

    [Fact]
    public void ValidatorChecksEveryConstraintOfOneType()
    {
        // Two ranges, one for each type the union may hold.
        foreach (var amount in new Amount[] { 6, 51L })
        {
            var held = new Held { Amount = amount };
            var results = new List<ValidationResult>();

            Assert.False(Validator.TryValidateObject(
                held, new ValidationContext(held), results, validateAllProperties: true));
            Assert.Equal("The Amount field is out of range.", Assert.Single(results).ErrorMessage);
        }
    }

    [Theory]
    [InlineData(
        "/held/search/1,6",
        """{"ids":["The ids field is out of range. At: ids[1]."]}""")]
    [InlineData(
        "/held/search/1?tags=a,abc,b",
        """{"tags":["The tags field has the wrong number of items.","The tags field has the wrong length. At: tags[1]."]}""")]
    [InlineData(
        "/held/search/1?words=a&words=abc",
        """{"words":["The words field has the wrong length. At: words[1]."]}""")]
    [InlineData(
        "/held/search/1?scores=6&scores=1",
        """{"scores":["The scores field is out of range. At: scores[0]."]}""")]
    [InlineData(
        "/held/search/1?totals=1,51",
        """{"totals":["The totals field is out of range. At: totals[1]."]}""")]
    [InlineData(
        "/held/search/6?tags=abc&scores=6",
        """{"ids":["The ids field is out of range. At: ids[0]."],"tags":["The tags field has the wrong length. At: tags[0]."],"scores":["The scores field is out of range. At: scores[0]."]}""")]
    public Task RefusesABrokenListParameter(string path, string errors) =>
        Refuses(Get(path), errors);

    [Fact]
    public Task RefusesABrokenHeaderOrCookieItemWithTheRest() => Refuses(
        Get("/held/search/6", ("x-scores", "1, 6"), ("Cookie", "crumbs=a%2Cabc")),
        """{"ids":["The ids field is out of range. At: ids[0]."],"sent":["The sent field is out of range. At: sent[1]."],"crumbs":["The crumbs field has the wrong length. At: crumbs[1]."]}""");

    [Fact]
    public async Task RefusesAConstrainedCookieHoldingABareComma()
    {
        using var response = await server.Client.SendAsync(
            Get("/held/search/1", ("Cookie", "crumbs=ab,ab")));
        var problem = JsonNode.Parse(await response.Content.ReadAsStringAsync())!;

        // Each item is valid, so it is the comma that is refused, with nothing to list.
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Null(problem["errors"]);
    }

    [Fact]
    public Task AcceptsListParametersAtTheLimitsAndLeftOut() => Accepts(Get(
        "/held/search/1,5?tags=ab,c&words=ab&scores=5&totals=50",
        ("x-scores", "5, 1"), ("Cookie", "crumbs=ab")));

    [Fact]
    public Task AcceptsListParametersLeftOut() => Accepts(Get("/held/search/1"));

    [Fact]
    public async Task RefusesAnItemThatIsNoNumberWithoutAList()
    {
        using var response = await server.Client.SendAsync(Get("/held/search/1?totals=x"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public Task ListsEverythingABodyAndItsParametersBreak()
    {
        var request = Send("/held/combined?tags=abc&scores=6", """{"tags":["abc"]}""");
        request.Headers.Add("Cookie", "crumbs=abc");

        return Refuses(
            request,
            """{"Tags":["The Tags field has the wrong length. At: Tags[0]."],"tags":["The tags field has the wrong length. At: tags[0]."],"scores":["The scores field is out of range. At: scores[0]."],"crumbs":["The crumbs field has the wrong length. At: crumbs[0]."]}""");
    }

    [Theory]
    [InlineData("/held/form", "application/x-www-form-urlencoded", "tags=a&tags=abc&scores=%7B%22k%22%3A6%7D&named=%7B%22k%22%3A%7B%22name%22%3A%22abc%22%7D%7D")]
    [InlineData("/held/xml", "application/xml", "<v><tags>a</tags><tags>abc</tags><scores><k>6</k></scores><named><k><name>abc</name></k></named></v>")]
    public Task RefusesBrokenHeldValuesOfAFormOrXml(string path, string type, string body) => Refuses(
        Send(path, body, type),
        """{"Tags":["The Tags field has the wrong length. At: Tags[1]."],"Scores":["The Scores field is out of range. At: Scores[k]."],"Named":["The Name field has the wrong length. At: Named[k].Name."]}""");
}
