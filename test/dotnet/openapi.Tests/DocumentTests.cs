using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace OpenApi.Tests;

public class NoService : DispatchProxy
{
    protected override object? Invoke(MethodInfo? method, object?[]? args) =>
        throw new NotImplementedException();
}

/// <summary>The served document and the one the spec's own emitter wrote.</summary>
public sealed class Documents : IAsyncLifetime
{
    public JsonNode Served { get; private set; } = null!;

    public JsonNode Expected { get; private set; } = null!;

    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { EnvironmentName = "Development" });
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Configuration["Authentication:Schemes:BearerAuth:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:BearerAuth:ValidAudiences:0"] = "sample";
        builder.Configuration["Authentication:Schemes:OAuth2Auth:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:OAuth2Auth:ValidAudiences:0"] = "sample";
        builder.Configuration["Authentication:Schemes:OpenIdConnectAuth:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:OpenIdConnectAuth:ValidAudiences:0"] = "sample";
        builder.Services.AddOpenApiApi();
        builder.Services.AddSingleton(DispatchProxy.Create<ISignedService, NoService>());
        builder.Services.AddSingleton(
            DispatchProxy.Create<OpenApi.Authentication.IApiKeyAuthValidator, NoService>());
        builder.Services.AddSingleton(
            DispatchProxy.Create<OpenApi.Authentication.IBasicAuthValidator, NoService>());
        builder.Services.AddSingleton(
            DispatchProxy.Create<OpenApi.Authentication.IDescribedValidator, NoService>());
        builder.Services.AddSingleton(DispatchProxy.Create<IWidgetsService, NoService>());
        builder.Services.AddSingleton(DispatchProxy.Create<IOpenApiService, NoService>());
        builder.Services.AddSingleton(DispatchProxy.Create<ITimesService, NoService>());
        builder.Services.AddSingleton(DispatchProxy.Create<IEncodedService, NoService>());
        builder.Services.AddSingleton(DispatchProxy.Create<IPetsService, NoService>());
        builder.Services.AddSingleton(DispatchProxy.Create<IDetailService, NoService>());
        builder.Services.AddSingleton(DispatchProxy.Create<ISwatchesService, NoService>());
        builder.Services.AddSingleton(DispatchProxy.Create<IZoosService, NoService>());
        builder.Services.AddSingleton(DispatchProxy.Create<IFormsService, NoService>());
        await using var app = builder.Build();
        app.UseOpenApiApi();
        app.MapOpenApiApi();
        await app.StartAsync();
        using var client = new HttpClient
        {
            BaseAddress = new Uri(app.Services.GetRequiredService<IServer>()
                .Features.Get<IServerAddressesFeature>()!.Addresses.First()),
        };
        using var response = await client.GetAsync("/openapi/v1.json");
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, text);
        Served = JsonNode.Parse(text)!;
        Expected = JsonNode.Parse(await File.ReadAllTextAsync(
            Environment.GetEnvironmentVariable("OPENAPI_DOCUMENT")
                ?? throw new InvalidOperationException("Set OPENAPI_DOCUMENT.")))!;
    }

    public Task DisposeAsync() => Task.CompletedTask;
}

public class DocumentTests(Documents documents) : IClassFixture<Documents>
{
    private static readonly string[] Verbs = ["get", "put", "post", "delete", "patch", "head"];

    private static IEnumerable<(string Name, JsonNode Operation)> Operations(JsonNode document) =>
        from path in document["paths"]!.AsObject()
        from entry in path.Value!.AsObject()
        where Verbs.Contains(entry.Key)
        select ($"{entry.Key} {path.Key}", entry.Value!);

    private static JsonNode Resolve(JsonNode document, JsonNode node)
    {
        while (node["$ref"] is { } reference)
        {
            node = reference.GetValue<string>()[2..].Split('/')
                .Aggregate(document, (found, part) => found[part]!);
        }

        return node;
    }

    /// <summary>What a schema says, in one line that two generators can agree on.</summary>
    private static string Shape(JsonNode document, JsonNode? schema, bool sent = false, int depth = 0)
    {
        if (schema is null || depth > 6)
        {
            return "?";
        }

        var node = Resolve(document, schema);
        var choices = (node["anyOf"] ?? node["oneOf"] ?? node["allOf"])?.AsArray()
            .Where(choice => choice!["type"]?.ToString() != "null").ToArray();
        if (choices is { Length: 1 })
        {
            // A default may stand beside a schema that several uses share.
            var fallback = node["default"] is { } given ? $" default={given}" : "";
            return Shape(document, choices[0], sent, depth) + fallback;
        }

        if (choices is { Length: > 1 })
        {
            return "either " + string.Join(" or ", choices
                .Select(choice => Shape(document, choice, sent, depth + 1)).Order(StringComparer.Ordinal));
        }

        var parts = new List<string>();
        if (node["enum"] is JsonArray values)
        {
            parts.Add("enum " + string.Join("|", values.Where(v => v is not null).Select(v => v!.ToString())));
        }
        else if (node["type"] is { } type)
        {
            var types = type is JsonArray many
                ? many.Select(t => t!.ToString()).Where(t => t != "null")
                : [type.ToString()];
            parts.Add(string.Join("|", types));
        }

        foreach (var name in new[] { "format", "default", "minLength", "maxLength", "pattern", "minimum", "maximum", "minItems", "maxItems" })
        {
            if (node[name] is { } limit)
            {
                parts.Add($"{name}={limit}");
            }
        }

        if (node["items"] is { } items)
        {
            parts.Add($"[{Shape(document, items, sent, depth + 1)}]");
        }

        if (node["properties"] is JsonObject properties)
        {
            var required = node["required"]?.AsArray().Select(r => r!.ToString()).ToHashSet() ?? [];
            // A request leaves out what the server sets, which one document marks and the other
            // drops.
            var shown = properties.Where(p => !sent || p.Value!["readOnly"]?.ToString() != "true");
            parts.Add("{" + string.Join(", ", shown.OrderBy(p => p.Key, StringComparer.Ordinal).Select(
                p => $"{p.Key}{(required.Contains(p.Key) ? "" : "?")}: {Shape(document, p.Value, sent, depth + 1)}")) + "}");
        }

        return string.Join(" ", parts);
    }

    /// <summary>The routes, statuses and schemas of a document.</summary>
    private static string[] Describe(JsonNode document)
    {
        var lines = new List<string>();
        foreach (var (name, operation) in Operations(document))
        {
            lines.Add($"{name} id={operation["operationId"]} deprecated={operation["deprecated"]?.ToString() ?? "false"}");
            foreach (var entry in operation["parameters"]?.AsArray() ?? [])
            {
                var parameter = Resolve(document, entry!);
                var location = parameter["in"]!.ToString();
                var wire = parameter["name"]!.ToString();
                // Header names ignore case, and the content type is told by the body.
                if (location == "header")
                {
                    wire = wire.ToLowerInvariant();
                    if (wire == "content-type")
                    {
                        continue;
                    }
                }

                // A label, matrix or delimited list says how its value is joined, and its prefix is not in the path.
                // A record or model says it too, whether it is in the query or in the path.
                var schema = parameter["schema"] is { } sent ? Resolve(document, sent) : null;
                var pairs = schema is not null
                    && (schema["additionalProperties"] is not null
                        || schema["properties"] is not null
                        || schema["type"]?.ToString() == "object");
                var said = parameter["style"]?.ToString();
                var style = "";
                if (said is "label" or "matrix" or "spaceDelimited" or "pipeDelimited" || pairs)
                {
                    // The style of a value that says none is the one OpenAPI gives its place.
                    said ??= location is "query" or "cookie" ? "form" : "simple";
                    var explode = parameter["explode"]?.GetValue<bool>() ?? said == "form";
                    style = $" style={said} explode={explode}";
                }

                lines.Add($"{name} {location} {wire} required={parameter["required"]?.ToString() ?? "false"}{style}: "
                    + Shape(document, parameter["schema"]));
            }

            if (operation["requestBody"] is { } request)
            {
                lines.Add($"{name} body required={Resolve(document, request)["required"]?.ToString() ?? "false"}");
                foreach (var content in Resolve(document, request)["content"]!.AsObject())
                {
                    lines.Add($"{name} takes {content.Key}: {Shape(document, content.Value!["schema"], true)}");
                }
            }

            foreach (var response in operation["responses"]!.AsObject())
            {
                var found = Resolve(document, response.Value!);
                lines.Add($"{name} {response.Key}");
                foreach (var content in found["content"]?.AsObject() ?? [])
                {
                    lines.Add($"{name} {response.Key} gives {content.Key}: {Shape(document, content.Value!["schema"])}");
                }

                foreach (var header in found["headers"]?.AsObject() ?? [])
                {
                    lines.Add($"{name} {response.Key} header {header.Key.ToLowerInvariant()}: "
                        + Shape(document, Resolve(document, header.Value!)["schema"]));
                }
            }
        }

        return [.. lines.Order(StringComparer.Ordinal)];
    }

    [Fact]
    public void DescribesTheRoutesStatusesAndSchemasOfTheSpec()
    {
        // The spec's document names the base of a model hierarchy only, where the served one names
        // each case. The patch of one is checked below.
        var expected = Describe(documents.Expected).Where(line => !line.StartsWith("patch /zoos ")).ToArray();
        var served = Describe(documents.Served).Where(line => !line.StartsWith("patch /zoos ")).ToArray();

        Assert.True(
            expected.SequenceEqual(served),
            "Only in the spec's document:\n" + string.Join("\n", expected.Except(served))
            + "\nOnly in the served document:\n" + string.Join("\n", served.Except(expected)));
    }

    /// <summary>The schemes of a document, and the ways to sign in to each operation.</summary>
    private static string[] Security(JsonNode document)
    {
        static string Way(JsonNode? way) => string.Join(" and ", way!.AsObject()
            .Select(scheme => $"{scheme.Key}[{string.Join(",", scheme.Value!.AsArray().Select(s => s!.ToString()))}]")
            .Order(StringComparer.Ordinal));

        // Written with its keys in order, so that only what it says is compared.
        static string Ordered(JsonNode? node) => node is JsonObject found
            ? "{" + string.Join(",", found.OrderBy(p => p.Key, StringComparer.Ordinal)
                .Select(p => $"{p.Key}:{Ordered(p.Value)}")) + "}"
            : node?.ToString() ?? "null";

        var lines = new List<string>();
        foreach (var scheme in document["components"]?["securitySchemes"]?.AsObject() ?? [])
        {
            lines.Add($"{scheme.Key}: {Ordered(scheme.Value)}");
        }

        foreach (var (name, operation) in Operations(document))
        {
            var ways = (operation["security"] ?? document["security"])?.AsArray();
            // No way listed, and one that asks for nothing, both let anyone call.
            var listed = ways?.Select(Way).Where(way => way.Length > 0).Order(StringComparer.Ordinal).ToArray();
            lines.Add($"{name}: {(listed is null ? "" : string.Join(" or ", listed))}"
                + (ways is { Count: > 0 } && ways.Any(way => way!.AsObject().Count == 0) ? " or anyone" : ""));
        }

        return [.. lines.Order(StringComparer.Ordinal)];
    }

    [Fact]
    public void DescribesHowToSignInAsTheSpecDoes()
    {
        var expected = Security(documents.Expected);
        var served = Security(documents.Served);

        Assert.True(
            expected.SequenceEqual(served),
            "Only in the spec's document:\n" + string.Join("\n", expected.Except(served))
            + "\nOnly in the served document:\n" + string.Join("\n", served.Except(expected)));
    }

    /// <summary>How each union tells its cases apart, and what each name stands for.</summary>
    private static string[] Discriminators(JsonNode document) =>
    [
        .. (from schema in document["components"]!["schemas"]!.AsObject()
            where schema.Value!["oneOf"] is not null && schema.Value["discriminator"] is not null
            let discriminator = schema.Value["discriminator"]!
            // The choice of null that a property which can be cleared has names no case.
            let choices = schema.Value["oneOf"]!.AsArray().Where(choice => choice!["$ref"] is not null)
                .Select(choice => choice!["$ref"]!.ToString()).Order(StringComparer.Ordinal)
            let mapping = discriminator["mapping"]!.AsObject()
            let targets = mapping.Select(entry => entry.Value!.ToString()).Order(StringComparer.Ordinal)
            // A merge-patch property has a component named after what holds its value.
            let name = Regex.Replace(schema.Key, "^Optional(Nullable)?Of", "")
            // A component that a clearable property refers to lists null beside its type.
            let type = schema.Value["type"] is JsonArray types
                ? types.Single(one => one!.ToString() != "null")
                : schema.Value["type"]
            select $"{name} by {discriminator["propertyName"]} type={type} "
                + (choices.SequenceEqual(targets) ? "" : "(the mapping and the choices differ) ")
                + string.Join(", ", mapping.OrderBy(entry => entry.Key, StringComparer.Ordinal).Select(
                    entry => $"{entry.Key}: " + Shape(
                        document, new JsonObject { ["$ref"] = entry.Value!.ToString() }))))
            .Order(StringComparer.Ordinal),
    ];

    [Fact]
    public void TellsTheCasesOfAUnionApartAsTheSpecDoes()
    {
        var expected = Discriminators(documents.Expected);
        var served = Discriminators(documents.Served);

        Assert.NotEmpty(expected);
        Assert.True(
            expected.SequenceEqual(served),
            "In the spec's document:\n" + string.Join("\n", expected)
            + "\nIn the served document:\n" + string.Join("\n", served));
    }

    [Fact]
    public void SaysOfTheApiWhatTheSpecsDocumentSays()
    {
        foreach (var member in new[] { "info", "externalDocs" })
        {
            Assert.True(
                JsonNode.DeepEquals(documents.Expected[member], documents.Served[member]),
                $"{documents.Expected[member]}\n{documents.Served[member]}");
        }
    }

    [Fact]
    public void MapsDiscriminatorsOnlyToComponentsThatExist()
    {
        var schemas = documents.Served["components"]!["schemas"]!.AsObject();
        var targets = Mappings(documents.Served).ToArray();

        Assert.NotEmpty(targets);
        Assert.All(targets, target => Assert.True(schemas.ContainsKey(target.Split('/')[^1]), target));
    }

    private static IEnumerable<string> Mappings(JsonNode? node) => node switch
    {
        JsonObject held => (held["discriminator"]?["mapping"] is JsonObject mapping
                ? mapping.Select(entry => entry.Value!.GetValue<string>())
                : [])
            .Concat(held.SelectMany(member => Mappings(member.Value))),
        JsonArray items => items.SelectMany(Mappings),
        _ => [],
    };

    [Fact]
    public void TellsTheCasesOfAModelHeldByAMergePatchApart()
    {
        var schemas = documents.Served["components"]!["schemas"]!.AsObject();
        var zoo = schemas["ZooMergePatchUpdate"]!["properties"]!;

        foreach (var name in new[] { "star", "other" })
        {
            var held = Resolve(documents.Served, zoo[name]!);
            Assert.Equal("kind", held["discriminator"]?["propertyName"]?.ToString());
            var cases = held["discriminator"]!["mapping"]!.AsObject().Select(entry => entry.Key).Order();
            Assert.Equal(["lion", "zebra"], cases);
        }

        // A list is replaced whole, so its models are told apart as the model is.
        var herd = Resolve(documents.Served, zoo["herd"]!);
        var item = Resolve(documents.Served, herd["items"]!);
        Assert.Equal("kind", item["discriminator"]?["propertyName"]?.ToString());
    }

    [Fact]
    public void KeepsAConstraintWithTheMergePatchPropertyItIsOn()
    {
        var zoo = documents.Served["components"]!["schemas"]!["ZooMergePatchUpdate"]!["properties"]!;

        Assert.Equal(1, Resolve(documents.Served, zoo["age"]!)["minimum"]?.GetValue<int>());
        Assert.Null(Resolve(documents.Served, zoo["years"]!)["minimum"]);
    }

    /// <summary>Whether each value of a document may be null, and whether it may be left out.</summary>
    private static Dictionary<string, (bool Null, bool Optional)> Nulls(JsonNode document)
    {
        var found = new Dictionary<string, (bool Null, bool Optional)>(StringComparer.Ordinal);

        // Every keyword that says something of a value has to leave room for null.
        bool Allows(JsonNode schema)
        {
            var node = Resolve(document, schema);
            // OpenAPI 3.0 writes `nullable`, and later versions list "null" among the types.
            if (node["nullable"]?.GetValue<bool>() == true)
            {
                return true;
            }

            var type = node["type"];
            var typed = type is null
                || (type is JsonArray types ? types.Any(t => t!.ToString() == "null") : type.ToString() == "null");
            var listed = node["enum"] is not JsonArray values || values.Contains(null);
            var chosen = new[] { "anyOf", "oneOf" }.All(keyword =>
                node[keyword] is not JsonArray choices || choices.Any(choice => Allows(choice!)));
            var all = node["allOf"] is not JsonArray parts || parts.All(part => Allows(part!));
            return typed && listed && chosen && all;
        }

        void Look(JsonNode? schema, string at, bool optional, bool allowed, int depth)
        {
            if (schema is null || depth > 4)
            {
                return;
            }

            var node = Resolve(document, schema);
            allowed |= Allows(node);
            var choices = (node["anyOf"] ?? node["oneOf"] ?? node["allOf"])?.AsArray();
            var others = choices?.Where(choice => Resolve(document, choice!)["type"]?.ToString() != "null").ToArray();
            if (others is { Length: 1 })
            {
                Look(others[0], at, optional, allowed, depth);
                return;
            }

            found[at] = (allowed, optional);
            Look(node["items"], at + "[]", false, false, depth + 1);
            if (node["additionalProperties"] is JsonObject values2)
            {
                Look(values2, at + "{}", false, false, depth + 1);
            }

            var required = node["required"]?.AsArray().Select(r => r!.ToString()).ToHashSet() ?? [];
            foreach (var property in node["properties"]?.AsObject() ?? [])
            {
                Look(property.Value, $"{at}.{property.Key}", !required.Contains(property.Key), false, depth + 1);
            }
        }

        foreach (var (name, operation) in Operations(document))
        {
            if (operation["requestBody"] is { } request)
            {
                var body = Resolve(document, request);
                var optional = body["required"]?.GetValue<bool>() != true;
                foreach (var content in body["content"]!.AsObject())
                {
                    Look(content.Value!["schema"], $"{name} takes {content.Key} ", optional, false, 0);
                }
            }

            foreach (var response in operation["responses"]!.AsObject())
            {
                foreach (var content in Resolve(document, response.Value!)["content"]?.AsObject() ?? [])
                {
                    Look(content.Value!["schema"], $"{name} {response.Key} {content.Key} ", false, false, 0);
                }
            }
        }

        return found;
    }

    [Fact]
    public void AllowsNullWhereTheSpecDoes()
    {
        var expected = Nulls(documents.Expected);
        var served = Nulls(documents.Served);

        // An optional property may also be served as nullable: the server reads null as left out.
        var wrong = expected.Keys.Intersect(served.Keys)
            .Where(at => expected[at].Null != served[at].Null && !(served[at].Null && served[at].Optional))
            .Select(at => $"{at}: {(served[at].Null ? "only the served document" : "only the spec")} allows null")
            .Order(StringComparer.Ordinal)
            .ToArray();

        Assert.True(wrong.Length == 0, string.Join("\n", wrong));
    }

    private const string ShadeRef = """{"$ref":"#/components/schemas/Shade"}""";

    private const string ShadeOrNull = """{"oneOf":[{"type":"null"},""" + ShadeRef + "]}";

    private static void Says(string expected, JsonNode? schema) =>
        Assert.True(
            JsonNode.DeepEquals(JsonNode.Parse(expected), schema),
            $"Expected {expected}, and the document says {schema?.ToJsonString() ?? "nothing"}.");

    [Fact]
    public void AllowsNullOnlyWhereAUseOfAnEnumMayBeNull()
    {
        var schemas = documents.Served["components"]!["schemas"]!;
        // The schema every use shares.
        Says("""{"enum":["light","dark"]}""", schemas["Shade"]);

        var swatch = schemas["Swatch"]!["properties"]!;
        Says(ShadeRef, swatch["shade"]);
        Says(ShadeRef, swatch["shades"]!["items"]);
        Says(ShadeRef, swatch["named"]!["additionalProperties"]);
        Says(ShadeOrNull, swatch["chosen"]);
        Says(ShadeOrNull, swatch["gaps"]!["items"]);
        Says(ShadeOrNull, swatch["holes"]!["additionalProperties"]);
        Says(ShadeOrNull, swatch["grid"]!["items"]!["items"]);

        var swatches = documents.Served["paths"]!["/swatches"]!;
        Says(ShadeOrNull, swatches["put"]!["requestBody"]!["content"]!["application/json"]!["schema"]!["items"]);
        Says(ShadeRef, swatches["put"]!["responses"]!["200"]!["content"]!["application/json"]!["schema"]!["items"]);

        // In a merge patch, only the property that can be cleared may be null.
        Says("""["light","dark",null]""", schemas["OptionalNullableOfShade"]!["enum"]);
        Says("""["light","dark"]""", schemas["OptionalOfShade"]!["enum"]);
    }

    // The comparison above passes over what may be null, so it is asked here.
    [Fact]
    public void AllowsNullInAListOfSmallNumbersAsInOtherLists()
    {
        var schemas = documents.Served["components"]!["schemas"]!;
        var numbers = schemas["Numbers"]!["properties"]!;
        const string List = "\"array\"";
        const string OrNull = """["null","array"]""";

        Says(List, numbers["small"]!["type"]);
        foreach (var (small, other) in new[]
        {
            ("smallOrNone", "counts"),
            ("smallMaybe", "countsMaybe"),
            ("smallMaybeOrNone", "countsMaybeOrNone"),
        })
        {
            Says(OrNull, numbers[small]!["type"]);
            Says(OrNull, numbers[other]!["type"]);
        }

        // As the spec has it, where a patch may clear either.
        var patch = schemas["ChangeMergePatchUpdate"]!["properties"]!;
        Says(OrNull, patch["small"]!["type"]);
        Says(OrNull, patch["smallOrNone"]!["type"]);

        var parts = documents.Served["paths"]!["/forms"]!["post"]!["requestBody"]!["content"]!
            ["multipart/form-data"]!["schema"]!;
        var form = Resolve(documents.Served, parts)["properties"]!;
        // Minimal API allows null in an optional part, and MVC does not.
        Says(form["counts"]!["type"]!.ToJsonString(), form["small"]!["type"]);

        // Nor does the comparison look at the values of a dictionary.
        const string Numbers = """{"type":"array","items":{"type":"integer","format":"uint8"}}""";
        Says(Numbers, numbers["smallByName"]!["additionalProperties"]);
        Says(Numbers, form["byName"]!["additionalProperties"]);
    }

    [Fact]
    public void KeepsSummariesAndDescriptions()
    {
        var list = documents.Served["paths"]!["/widgets"]!["get"]!;

        Assert.Equal("List widgets", list["summary"]!.ToString());
        Assert.Equal("Every widget, a page at a time.", list["description"]!.ToString());
    }
}
