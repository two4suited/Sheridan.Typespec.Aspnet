using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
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
        ["bySharedKey"] = "/items/by-shared-key",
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
        Action<IServiceCollection>? also = null,
        bool ownMapping = false,
        string? accept = null,
        List<string>? problems = null,
        Action<IServiceCollection>? first = null)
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

        first?.Invoke(builder.Services);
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
        if (ownMapping)
        {
            MapRoutes(app);
        }
        else
        {
            app.MapAuthApi();
        }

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

        if (accept is not null)
        {
            request.Headers.Add("Accept", accept);
        }

        using var response = await client.SendAsync(request);
        var status = (int)response.StatusCode;
        if (status is 401 or 403)
        {
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
            var problem = JsonNode.Parse(await response.Content.ReadAsStringAsync())!.AsObject();
            problem.Remove("traceId");
            problems?.Add(problem.ToJsonString());
        }

        // The service of these tests says it is not implemented, which only a caller let in hears.
        return status == 501 ? 200 : status;
    }

    // Ask() requires a problem of every 401 and 403.
    [Theory]
    [InlineData("text/plain")]
    [InlineData("text/html")]
    [InlineData("application/xml")]
    public async Task RefusesWithAProblemWhateverIsAccepted(string accept)
    {
        var problems = new List<string>();
        foreach (var sent in new[] { null, accept })
        {
            Assert.Equal(401, await Ask("list", accept: sent, problems: problems));
            Assert.Equal(
                403,
                await Ask("needsRole", Token(("role", "viewer")), accept: sent, problems: problems));
        }

        Assert.Equal(problems.Take(2), problems.Skip(2));
    }

#if CONTROLLERS
    // MVC's writer would answer with XML, whether the host added MVC before or after the API.
    [Theory]
    [InlineData(true, "application/xml")]
    [InlineData(false, "application/xml")]
    [InlineData(true, "application/xml, application/json;q=0.5")]
    [InlineData(false, "application/xml, application/json;q=0.5")]
    public async Task RefusesWithJsonWhereTheHostAddsXml(bool before, string accept)
    {
        Action<IServiceCollection> xml = services => Microsoft.Extensions.DependencyInjection
            .MvcXmlMvcBuilderExtensions.AddXmlSerializerFormatters(services.AddControllers());

        Assert.Equal(401, await Ask(
            "list",
            accept: accept,
            also: before ? null : xml,
            first: before ? xml : null));
        Assert.Equal(403, await Ask(
            "needsRole",
            Token(("role", "viewer")),
            accept: accept,
            also: before ? null : xml,
            first: before ? xml : null));
    }
#endif

    // The generated routes are marked, whoever maps them.
    [Fact]
    public async Task RefusesWithAProblemOnRoutesTheHostMaps()
    {
        Assert.Equal(401, await Ask("list", accept: "text/plain", ownMapping: true));
        Assert.Equal(
            403,
            await Ask("needsRole", Token(("role", "viewer")), accept: "text/plain", ownMapping: true));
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
    [InlineData("bySharedKey")]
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
    public Task DoesNotStartWithAPolicyThatChoosesSchemes() =>
        Refuses("Staff", services => services.AddAuthorizationBuilder()
            .AddPolicy("Adults", policy => policy.RequireAuthenticatedUser())
            .AddPolicy("Staff", policy => policy.AddAuthenticationSchemes("QueryKey").RequireAuthenticatedUser()));

    // Declared after the generated ones, it would take its place, whatever the case of its name.
    [Fact]
    public Task DoesNotStartWithAPolicyInPlaceOfAGeneratedOne() =>
        Refuses("Spec.Auth.Items.needsRole", services =>
        {
            Declared.Policies(services);
            services.AddAuthorizationBuilder()
                .AddPolicy("spec.auth.items.NEEDSROLE", policy => policy.RequireAssertion(_ => true));
        });

    [Fact]
    public Task DoesNotStartWithoutAPolicyTheSpecNames() =>
        Refuses("Staff", services => services.AddAuthorizationBuilder()
            .AddPolicy("Adults", policy => policy.RequireAuthenticatedUser()));

    // A host may serve the routes itself, with Map...Api() never called.
    [Theory]
    [InlineData("list", null, 401)]
    [InlineData("needsRole", "viewer", 403)]
    [InlineData("needsRole", "admin", 200)]
    public async Task JudgesCallersOfRoutesTheHostMaps(string operation, string? role, int status) =>
        Assert.Equal(status, await Ask(
            operation, role is null ? null : Token(("role", role)), ownMapping: true));

    // A host built without WebApplication cannot call Map...Api() at all.
    [Fact]
    public async Task DoesNotStartAGenericHostWithAPolicyInPlaceOfAGeneratedOne()
    {
        using var host = GenericHostWithAReplacedPolicy(captureStartupErrors: false);

        var thrown = await Assert.ThrowsAsync<InvalidOperationException>(() => host.StartAsync());

        Assert.Contains("Spec.Auth.Items.needsRole", thrown.Message);
    }

    // As IIS in-process does: the app then starts, and must serve no route.
    [Fact]
    public async Task ServesNothingWhereStartupErrorsAreCaptured()
    {
        using var host = GenericHostWithAReplacedPolicy(captureStartupErrors: true);
        await host.StartAsync();
        var addresses = host.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!;
        using var client = new HttpClient { BaseAddress = new Uri(addresses.Addresses.First()) };

        foreach (var operation in new[] { "needsRole", "open" })
        {
            using var response = await client.GetAsync(Routes[operation]);

            Assert.Equal(500, (int)response.StatusCode);
        }
    }

    private static IHost GenericHostWithAReplacedPolicy(bool captureStartupErrors) =>
        new HostBuilder()
            .ConfigureWebHost(web => web
                .UseKestrel()
                .UseUrls("http://127.0.0.1:0")
                .CaptureStartupErrors(captureStartupErrors)
                .ConfigureServices(services =>
                {
                    services.AddRouting();
                    Register(services);
                    Declared.Policies(services);
                    services.AddAuthorizationBuilder()
                        .AddPolicy("Spec.Auth.Items.needsRole", policy => policy.RequireAssertion(_ => true));
                })
                .Configure(app =>
                {
                    app.UseRouting();
                    app.UseAuthentication();
                    app.UseAuthorization();
                    app.UseEndpoints(MapRoutes);
                }))
            .Build();

    private static void MapRoutes(IEndpointRouteBuilder routes)
    {
#if CONTROLLERS
        routes.MapControllers();
#else
        routes.MapGroup("").MapItemsEndpoints();
#endif
    }

    private static void Register(IServiceCollection services)
    {
        services.AddAuthApi();
        services.AddSingleton(DispatchProxy.Create<IItemsService, NoItems>());
        Validators.Add(services);
    }

    /// <summary>
    /// A host declaring these policies stops, saying which is at fault, whether it calls
    /// Map...Api() or serves the routes itself.
    /// </summary>
    private static async Task Refuses(string named, Action<IServiceCollection> declare)
    {
        WebApplication Build()
        {
            var builder = WebApplication.CreateBuilder();
            builder.WebHost.UseUrls("http://127.0.0.1:0");
            builder.Configuration["Authentication:Schemes:BearerAuth:Authority"] = "https://login.example.com";
            builder.Configuration["Authentication:Schemes:BearerAuth:ValidAudiences:0"] = "items";
            builder.Configuration["Authentication:Schemes:Scoped:Authority"] = "https://login.example.com";
            builder.Configuration["Authentication:Schemes:Scoped:ValidAudiences:0"] = "items";
            Register(builder.Services);
            declare(builder.Services);
            return builder.Build();
        }

        await using var mapped = Build();
        var atMapping = Assert.Throws<InvalidOperationException>(() => mapped.MapAuthApi());
        Assert.Contains(named, atMapping.Message, StringComparison.OrdinalIgnoreCase);

        await using var own = Build();
        own.UseAuthApi();
        MapRoutes(own);
        var atStart = await Assert.ThrowsAsync<InvalidOperationException>(() => own.StartAsync());
        Assert.Contains(named, atStart.Message, StringComparison.OrdinalIgnoreCase);
    }
}
