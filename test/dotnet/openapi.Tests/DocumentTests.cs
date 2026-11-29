using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Text.Json.Nodes;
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
        builder.Services.AddOpenApiApi();
        builder.Services.AddSingleton(DispatchProxy.Create<IWidgetsService, NoService>());
        builder.Services.AddSingleton(DispatchProxy.Create<IOpenApiService, NoService>());
        builder.Services.AddSingleton(DispatchProxy.Create<ITimesService, NoService>());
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
            return Shape(document, choices[0], sent, depth);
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

        foreach (var name in new[] { "minLength", "maxLength", "pattern", "minimum", "maximum", "minItems", "maxItems" })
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

                lines.Add($"{name} {location} {wire} required={parameter["required"]?.ToString() ?? "false"}: "
                    + Shape(document, parameter["schema"]));
            }

            if (operation["requestBody"] is { } request)
            {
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
        var expected = Describe(documents.Expected);
        var served = Describe(documents.Served);

        Assert.True(
            expected.SequenceEqual(served),
            "Only in the spec's document:\n" + string.Join("\n", expected.Except(served))
            + "\nOnly in the served document:\n" + string.Join("\n", served.Except(expected)));
    }

    [Fact]
    public void KeepsSummariesAndDescriptions()
    {
        var list = documents.Served["paths"]!["/widgets"]!["get"]!;

        Assert.Equal("List widgets", list["summary"]!.ToString());
        Assert.Equal("Every widget, a page at a time.", list["description"]!.ToString());
    }
}
