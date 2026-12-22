using System;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Auth.Tests;

/// <summary>
/// Operations that anyone may call, but that a caller can sign in to. Both styles are tested with
/// these (see compile-samples).
/// </summary>
public class OptionalSignInTests
{
    /// <summary>Who the service is told is calling, by the names of their identities.</summary>
    private static async Task<string> Caller(
        string path, string? defaultScheme, params (string Name, string Value)[] headers)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Configuration["Authentication:Schemes:BearerAuth:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:BearerAuth:ValidAudiences:0"] = "items";
        builder.Configuration["Authentication:Schemes:Scoped:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:Scoped:ValidAudiences:0"] = "items";
        Declared.Policies(builder.Services);
        builder.Services.AddAuthApi();
        if (defaultScheme is not null)
        {
            builder.Services.AddAuthentication(defaultScheme);
        }

        builder.Services.AddSingleton(DispatchProxy.Create<IItemsService, NoItems>());
        Validators.Add(builder.Services);
        await using var app = builder.Build();
        ClaimsPrincipal? user = null;
        app.Use(async (context, next) =>
        {
            await next(context);
            user = context.User;
        });
        app.UseAuthApi();
        app.MapAuthApi();
        await app.StartAsync();
        using var client = new HttpClient(new HttpClientHandler { UseCookies = false })
        {
            BaseAddress = new Uri(app.Urls.First()),
        };
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        foreach (var (name, value) in headers)
        {
            Assert.True(request.Headers.TryAddWithoutValidation(name, value));
        }

        using var response = await client.SendAsync(request);
        // Whoever calls reaches the service, which implements nothing.
        Assert.Equal(501, (int)response.StatusCode);
        await app.StopAsync();
        return user!.Identity!.IsAuthenticated
            ? string.Join(",", user.Identities.Select(identity => identity.Name))
            : "nobody";
    }

    [Theory]
    [InlineData(null, null, "nobody")]
    [InlineData("right", null, "caller")]
    [InlineData("wrong", null, "nobody")]
    [InlineData(null, "right", "caller")]
    [InlineData("wrong", "right", "caller")]
    // The first way that is met is the one used.
    [InlineData("right", "right", "caller")]
    public async Task SignsInACallerWhoSendsCredentials(string? key, string? cookie, string who)
    {
        (string, string)[] headers =
        [
            .. key is null ? Array.Empty<(string, string)>() : [("x-api-key", key)],
            .. cookie is null ? Array.Empty<(string, string)>() : [("Cookie", $"session={cookie}")],
        ];

        Assert.Equal(who, await Caller("/items/optional", null, headers));
    }

    [Fact]
    public async Task SignsInWithTheCookieThatIsJudgedForAnotherSite() =>
        Assert.Equal("caller", await Caller("/items/open-cookie", null, ("Cookie", "session=right")));

    [Theory]
    [InlineData("", null, "nobody")]
    [InlineData("?key=right", null, "nobody")]
    [InlineData("", "session=right", "nobody")]
    [InlineData("?key=right", "session=wrong", "nobody")]
    [InlineData("?key=right", "session=right", "caller,caller")]
    public async Task AsksForEverySchemeOfAWay(string query, string? cookie, string who) =>
        Assert.Equal(
            who,
            await Caller("/items/optional-two" + query, null, cookie is null ? [] : [("Cookie", cookie)]));

    /// <summary>The host's default scheme signs nobody in where the operation does not name it.</summary>
    [Fact]
    public async Task PassesOverADefaultSchemeThatTheOperationDoesNotName()
    {
        Assert.Equal("nobody", await Caller("/items/optional?key=right", "QueryKey"));
        Assert.Equal("caller", await Caller("/items/optional?key=right", "QueryKey", ("x-api-key", "right")));
    }
}
