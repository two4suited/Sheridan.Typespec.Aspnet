#nullable enable
// Compiled into each sample's tests, together with the stubs scaffolded for that sample.
using System;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Stubs;

public class StubTests
{
    private static readonly MethodInfo[] Methods = typeof(StubTests).Assembly
        .GetTypes()
        .Where(type => type.IsClass && (type.Namespace?.Contains(".Api.Services") ?? false))
        .SelectMany(type => type.GetMethods(
            BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
        .ToArray();

    /// <summary>The host of a sample describes itself, whatever its spec holds.</summary>
    [Fact]
    public async Task ServesAnOpenApiDocument()
    {
        // The extensions are named after the project, which differs from sample to sample.
        var setup = Assembly.Load("CompileCheck")
            .GetTypes()
            .Single(type => type.IsPublic && type.Name.EndsWith("ApiExtensions"));
        MethodInfo Extension(string verb) =>
            setup.GetMethods().Single(method => method.Name.StartsWith(verb) && method.Name.EndsWith("Api"));
        var builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { EnvironmentName = "Development" });
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        // A sample that signs callers in needs to be told whose tokens to accept.
        builder.Configuration["Authentication:Schemes:BearerAuth:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:BearerAuth:ValidAudiences:0"] = "sample";
        builder.Configuration["Authentication:Schemes:Scoped:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:Scoped:ValidAudiences:0"] = "sample";
        builder.Configuration["Authentication:Schemes:OAuth2Auth:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:OAuth2Auth:ValidAudiences:0"] = "sample";
        builder.Configuration["Authentication:Schemes:OpenIdConnectAuth:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:OpenIdConnectAuth:ValidAudiences:0"] = "sample";
        // And a way to sign in where its spec declares none.
        builder.Services.AddAuthentication("Stub").AddCookie("Stub");
        // And the policies its spec names.
        builder.Services.AddAuthorizationBuilder()
            .AddPolicy("Adults", policy => policy.RequireAssertion(_ => true))
            .AddPolicy("Staff", policy => policy.RequireAssertion(_ => true));
        Extension("Add").Invoke(null, [builder.Services]);
        var validators = typeof(StubTests).Assembly.GetTypes()
            .Where(type => type.IsClass && (type.Namespace?.EndsWith(".Api.Authentication") ?? false));
        foreach (var type in Methods.Select(method => method.DeclaringType!).Distinct().Concat(validators))
        {
            builder.Services.AddScoped(Assert.Single(type.GetInterfaces()), type);
        }

        await using var app = builder.Build();
        Extension("Use").Invoke(null, [app]);
        Extension("Map").Invoke(null, [app]);
        await app.StartAsync();
        using var client = new HttpClient { BaseAddress = new Uri(app.Urls.First()) };
        // A versioned spec has a document for each version, named after it, in place of "v1".
        var document = Environment.GetEnvironmentVariable("DOCUMENT_NAME") ?? "v1";
        using var response = await client.GetAsync($"/openapi/{document}.json");
        var text = await response.Content.ReadAsStringAsync();

        // A spec without operations has nothing to describe.
        if (Methods.Length > 0)
        {
            Assert.True(response.IsSuccessStatusCode, text);
        }
    }


    // A stub uses none of its arguments, so any will do.
    private static object? Call(MethodInfo method) => method.Invoke(
        Activator.CreateInstance(method.DeclaringType!),
        method.GetParameters()
            .Select(p => p.ParameterType.IsValueType ? Activator.CreateInstance(p.ParameterType) : null)
            .ToArray());

#if MOCKS
    /// <summary>Every stub answers with data that can be written as JSON.</summary>
    [Fact]
    public async Task EveryStubReturnsSampleData()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        // The generated code's namespace differs from sample to sample.
        var setup = Assembly.Load("CompileCheck")
            .GetTypes()
            .Single(type => type.Name == "JsonSetup")
            .GetMethod("Configure")!;
        setup.Invoke(null, [options]);

        foreach (var method in Methods)
        {
            // An operation with no success response has nothing to mock.
            object? task;
            try
            {
                task = Call(method);
            }
            catch (TargetInvocationException exception) when (exception.InnerException is NotImplementedException)
            {
                continue;
            }

            await (Task)task!;
            var union = task.GetType().GetProperty("Result")!.GetValue(task)!;
            var found = union.GetType().GetProperty("Value")!.GetValue(union)!;
            var body = found.GetType().GetProperty("Body");
            // A file is sent as its bytes, not as JSON.
            if (body is not null && body.PropertyType.Name == "FileContent")
            {
                var content = body.PropertyType.GetProperty("Content")!.GetValue(body.GetValue(found));
                Assert.NotEqual(0, ((global::System.IO.Stream)content!).Length);
            }
            // A stream is written as it is given, and not as one JSON value.
            else if (body is not null && body.PropertyType.IsGenericType
                && body.PropertyType.GetGenericTypeDefinition() == typeof(global::System.Collections.Generic.IAsyncEnumerable<>))
            {
                Assert.NotNull(body.GetValue(found));
            }
            else if (body is not null)
            {
                var json = JsonSerializer.Serialize(body.GetValue(found), body.PropertyType, options);
                Assert.NotEmpty(json);
            }
        }
    }
#else
    [Fact]
    public void EveryStubSaysItIsNotImplemented()
    {
        Assert.All(Methods, method =>
        {
            var thrown = Assert.Throws<TargetInvocationException>(() => Call(method));
            Assert.IsType<NotImplementedException>(thrown.InnerException);
        });
    }
#endif
}
