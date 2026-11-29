using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Xunit;

namespace Auth.Tests;

/// <summary>
/// The routes of the API, called by callers it allows and callers it refuses. Both styles are
/// tested with these (see compile-samples).
/// </summary>
public class PolicyTests
{
    private const string Issuer = "https://issuer.example.com";

    // Made for each run, so that no key is kept in the repository.
    private static readonly byte[] Key = RandomNumberGenerator.GetBytes(32);

    private static string Token(params (string Type, object Value)[] claims) =>
        new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = Issuer,
            Audience = "items",
            Claims = claims.Append(("sub", "caller")).ToDictionary(c => c.Item1, c => c.Item2),
            Expires = DateTime.UtcNow.AddMinutes(5),
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(Key), SecurityAlgorithms.HmacSha256),
        });

    private static readonly Dictionary<string, string> Routes = new()
    {
        ["list"] = "/items",
        ["byHeader"] = "/items/by-header",
        ["byQuery"] = "/items/by-query",
        ["byCookie"] = "/items/by-cookie",
        ["byPassword"] = "/items/by-password",
        ["needsRole"] = "/items/role",
        ["needsClaim"] = "/items/claim",
        ["needsAnyClaim"] = "/items/any-claim",
        ["needsScope"] = "/items/scope",
        ["needsPolicy"] = "/items/named",
        ["needsBoth"] = "/items/both",
        ["listedScopes"] = "/items/listed-scopes",
        ["needsTwo"] = "/items/two",
        ["open"] = "/items/open",
    };

    /// <summary>
    /// The status the route of an operation answers with, as 200 when the caller reaches the
    /// service. A caller who does not is answered with a problem.
    /// </summary>
    private static async Task<int> Ask(
        string operation,
        string? token = null,
        string? key = null,
        bool mapped = true,
        Action<IServiceCollection>? also = null)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        foreach (var scheme in new[] { "BearerAuth", "Scoped" })
        {
            var section = $"Authentication:Schemes:{scheme}";
            builder.Configuration[$"{section}:ValidIssuer"] = Issuer;
            builder.Configuration[$"{section}:ValidAudiences:0"] = "items";
            builder.Configuration[$"{section}:SigningKeys:0:Issuer"] = Issuer;
            builder.Configuration[$"{section}:SigningKeys:0:Value"] = Convert.ToBase64String(Key);
        }

        builder.Services.AddAuthApi();
        builder.Services.AddSingleton(DispatchProxy.Create<IItemsService, NoItems>());
        Validators.Add(builder.Services);
        Declared.Policies(builder.Services);
        foreach (var scheme in new[] { "BearerAuth", "Scoped" })
        {
            builder.Services.Configure<JwtBearerOptions>(scheme, options => options.MapInboundClaims = mapped);
        }

        also?.Invoke(builder.Services);
        await using var app = builder.Build();
        app.UseAuthApi();
        app.MapAuthApi();
        await app.StartAsync();
        using var client = new HttpClient { BaseAddress = new Uri(app.Urls.First()) };
        using var request = new HttpRequestMessage(HttpMethod.Get, Routes[operation]);
        if (token is not null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        if (key is not null)
        {
            request.Headers.Add("x-api-key", key);
        }

        using var response = await client.SendAsync(request);
        var status = (int)response.StatusCode;
        if (status is 401 or 403)
        {
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        }

        // The service of these tests says it is not implemented, which only a caller let in hears.
        return status == 501 ? 200 : status;
    }

    [Fact]
    public async Task LetsAnyoneCallWhatTheSpecLeavesOpen()
    {
        Assert.Equal(200, await Ask("open"));
        Assert.Equal(200, await Ask("open", "not a token"));
    }

    // A policy of the host for routes that say nothing must not close those said to be open.
    [Fact]
    public async Task KeepsAnOpenRouteOpenUnderAFallbackPolicy() =>
        Assert.Equal(200, await Ask(
            "open",
            also: services => services.AddAuthorizationBuilder()
                .SetFallbackPolicy(new AuthorizationPolicyBuilder("BearerAuth").RequireAuthenticatedUser().Build())));

    [Theory]
    [InlineData("list")]
    [InlineData("byHeader")]
    [InlineData("byQuery")]
    [InlineData("byCookie")]
    [InlineData("byPassword")]
    [InlineData("needsClaim")]
    [InlineData("needsAnyClaim")]
    [InlineData("needsBoth")]
    [InlineData("needsRole")]
    [InlineData("needsScope")]
    [InlineData("needsPolicy")]
    [InlineData("needsTwo")]
    [InlineData("listedScopes")]
    public async Task AsksACallerNobodyKnowsToSignIn(string operation) =>
        Assert.Equal(401, await Ask(operation));

    [Fact]
    public async Task AllowsWhoeverSignedInWhereNothingMoreIsNeeded() =>
        Assert.Equal(200, await Ask("list", Token()));

    [Theory]
    [InlineData("needsRole", "role", "admin", 200)]
    [InlineData("needsRole", "role", "editor", 200)]
    [InlineData("needsRole", "role", "viewer", 403)]
    [InlineData("needsRole", "role", "Admin", 403)]
    [InlineData("needsClaim", "tenant", "a", 200)]
    [InlineData("needsClaim", "tenant", "b", 200)]
    [InlineData("needsClaim", "tenant", "c", 403)]
    [InlineData("needsClaim", "other", "a", 403)]
    // A claim type is compared without case, and its value with it.
    [InlineData("needsClaim", "Tenant", "a", 200)]
    [InlineData("needsClaim", "tenant", "A", 403)]
    [InlineData("needsAnyClaim", "badge", "anything", 200)]
    [InlineData("needsAnyClaim", "other", "badge", 403)]
    [InlineData("needsPolicy", "age", "adult", 200)]
    [InlineData("needsPolicy", "staff", "yes", 200)]
    [InlineData("needsPolicy", "age", "child", 403)]
    public async Task JudgesWhatACallerHas(string operation, string claim, string value, int status) =>
        Assert.Equal(status, await Ask(operation, Token((claim, value))));

    // With and without the renaming of "scp" that JwtBearer does when it maps claims.
    [Theory]
    [InlineData("scp", "other items.read", 200)]
    [InlineData("scope", "items.all", 200)]
    [InlineData("scp", "items.reader", 403)]
    [InlineData("scp", "ITEMS.READ", 403)]
    [InlineData("permissions", "items.read", 403)]
    public async Task ReadsScopes(string claim, string value, int status)
    {
        Assert.Equal(status, await Ask("needsScope", Token((claim, value)), mapped: true));
        Assert.Equal(status, await Ask("needsScope", Token((claim, value)), mapped: false));
    }

    [Theory]
    [InlineData("admin", "items.write", 200)]
    [InlineData("admin", "items.read", 403)]
    [InlineData("editor", "items.write", 403)]
    public async Task NeedsEverythingTheSpecNeeds(string role, string scope, int status) =>
        Assert.Equal(status, await Ask("needsBoth", Token(("role", role), ("scp", scope))));

    [Theory]
    [InlineData("items.listed", null, 200)]
    [InlineData("items.other", null, 403)]
    [InlineData(null, "right", 200)]
    [InlineData("items.other", "right", 200)]
    public async Task NeedsTheScopesOfTheWayUsed(string? scope, string? key, int status) =>
        Assert.Equal(status, await Ask("listedScopes", scope is null ? null : Token(("scp", scope)), key));

    [Theory]
    [InlineData(true, "right", 200)]
    [InlineData(true, null, 403)]
    [InlineData(false, "right", 403)]
    [InlineData(true, "wrong", 403)]
    public async Task NeedsEverySchemeRequiredTogether(bool token, string? key, int status) =>
        Assert.Equal(status, await Ask("needsTwo", token ? Token() : null, key));

    [Theory]
    [InlineData("byHeader", "right", 200)]
    [InlineData("byHeader", "wrong", 401)]
    public async Task AsksAValidatorAboutAKey(string operation, string key, int status) =>
        Assert.Equal(status, await Ask(operation, key: key));

    [Fact]
    public async Task RefusesTheCredentialsOfAnotherOperation() =>
        Assert.Equal(401, await Ask("list", key: "right"));

    [Fact]
    public void DoesNotStartWithAPolicyThatChoosesSchemes() =>
        Refuses("Staff", services => services.AddAuthorizationBuilder()
            .AddPolicy("Adults", policy => policy.RequireAuthenticatedUser())
            .AddPolicy("Staff", policy => policy.AddAuthenticationSchemes("QueryKey").RequireAuthenticatedUser()));

    // Declared after the generated ones, it would take its place, whatever the case of its name.
    [Fact]
    public void DoesNotStartWithAPolicyInPlaceOfAGeneratedOne() =>
        Refuses("Spec.Auth.Items.needsRole", services =>
        {
            Declared.Policies(services);
            services.AddAuthorizationBuilder()
                .AddPolicy("spec.auth.items.NEEDSROLE", policy => policy.RequireAssertion(_ => true));
        });

    [Fact]
    public void DoesNotStartWithoutAPolicyTheSpecNames() =>
        Refuses("Staff", services => services.AddAuthorizationBuilder()
            .AddPolicy("Adults", policy => policy.RequireAuthenticatedUser()));

    /// <summary>A host declaring these policies stops, saying which is at fault.</summary>
    private static void Refuses(string named, Action<IServiceCollection> declare)
    {
        var builder = WebApplication.CreateBuilder();
        builder.Configuration["Authentication:Schemes:BearerAuth:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:BearerAuth:ValidAudiences:0"] = "items";
        builder.Configuration["Authentication:Schemes:Scoped:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:Scoped:ValidAudiences:0"] = "items";
        builder.Services.AddAuthApi();
        builder.Services.AddSingleton(DispatchProxy.Create<IItemsService, NoItems>());
        Validators.Add(builder.Services);
        declare(builder.Services);
        var app = builder.Build();

        var thrown = Assert.Throws<InvalidOperationException>(() => app.MapAuthApi());

        Assert.Contains(named, thrown.Message, StringComparison.OrdinalIgnoreCase);
    }
}
