using System;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Reflection;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Company;
using Company.Authentication;
using Company.Back.Office;
using Company.Shop;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Xunit;

namespace Separate.Tests;

/// <summary>A service that is never implemented.</summary>
public class Unimplemented : DispatchProxy
{
    protected override object? Invoke(MethodInfo? method, object?[]? args) =>
        throw new NotImplementedException();
}

/// <summary>Accepts one credential: the key, or the password of any user.</summary>
public class Accepts(string right) : IKeyValidator, IBasicAuthValidator, IApiKeyAuthValidator
{
    private Task<ClaimsPrincipal?> Judge(string given) =>
        Task.FromResult(given == right ? new ClaimsPrincipal(new ClaimsIdentity("test")) : null);

    Task<ClaimsPrincipal?> IKeyValidator.ValidateAsync(string apiKey, CancellationToken cancellationToken) =>
        Judge(apiKey);

    Task<ClaimsPrincipal?> IApiKeyAuthValidator.ValidateAsync(string apiKey, CancellationToken cancellationToken) =>
        Judge(apiKey);

    Task<ClaimsPrincipal?> IBasicAuthValidator.ValidateAsync(
        string userName, string password, CancellationToken cancellationToken) =>
        Judge(password);
}

/// <summary>
/// Two services that name their schemes alike, together and apart. Both styles are tested with
/// these.
/// </summary>
public class SeparateTests
{
    private const string Issuer = "https://issuer.example.com";
    private const string Shop = "/orders";
    private const string Office = "/users";

    // Made for each run, so that no key is kept in the repository.
    private static readonly byte[] Key = RandomNumberGenerator.GetBytes(32);

    private static AuthenticationHeaderValue Token(string audience) =>
        new("Bearer", new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = Issuer,
            Audience = audience,
            Expires = DateTime.UtcNow.AddMinutes(5),
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(Key), SecurityAlgorithms.HmacSha256),
        }));

    private static AuthenticationHeaderValue Password(string password) =>
        new("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes($"user:{password}")));

    // Accepts tokens made for an audience of the scheme's own.
    private static void Configure(WebApplicationBuilder builder, string scheme, string audience)
    {
        var section = $"Authentication:Schemes:{scheme}";
        builder.Configuration[$"{section}:ValidIssuer"] = Issuer;
        builder.Configuration[$"{section}:ValidAudiences:0"] = audience;
        builder.Configuration[$"{section}:SigningKeys:0:Issuer"] = Issuer;
        builder.Configuration[$"{section}:SigningKeys:0:Value"] = Convert.ToBase64String(Key);
    }

    private static WebApplicationBuilder Host()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        Configure(builder, "BearerAuth", "shop");
        builder.Services.AddCompanyApi();
        builder.Services.AddSingleton(DispatchProxy.Create<IOrdersService, Unimplemented>());
        builder.Services.AddSingleton(DispatchProxy.Create<IUsersService, Unimplemented>());
        var shared = new Accepts("right");
        builder.Services.AddSingleton<IKeyValidator>(shared);
        builder.Services.AddSingleton<IBasicAuthValidator>(shared);
        builder.Services.AddSingleton<IApiKeyAuthValidator>(new Accepts("audit"));
        return builder;
    }

    /// <summary>What a host adds to give a service credentials of its own.</summary>
    private static void Separate(
        WebApplicationBuilder builder, string service = "Back.Office", string own = "office")
    {
        builder.Services.SeparateCompanyAuthentication(service);
        Configure(builder, $"{service}.BearerAuth", own);
        builder.Services.AddKeyedSingleton<IKeyValidator>($"{service}.Key", new Accepts(own));
        builder.Services.AddKeyedSingleton<IBasicAuthValidator>($"{service}.BasicAuth", new Accepts(own));
    }

    private static async Task<int> Ask(
        WebApplication app, string path, AuthenticationHeaderValue? authorization = null,
        string? key = null, string? auditKey = null)
    {
        using var client = new HttpClient { BaseAddress = new Uri(app.Urls.First()) };
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Authorization = authorization;
        if (key is not null)
        {
            request.Headers.Add("x-api-key", key);
        }

        if (auditKey is not null)
        {
            request.Headers.Add("x-audit-key", auditKey);
        }

        using var response = await client.SendAsync(request);

        // The service says it is not implemented, which only a caller let in hears.
        var answered = (int)response.StatusCode;
        return answered == 501 ? 200 : answered;
    }

    private static async Task<WebApplication> Start(WebApplicationBuilder builder)
    {
        var app = builder.Build();
        app.UseCompanyApi();
        app.MapCompanyApi();
        await app.StartAsync();
        return app;
    }

    [Theory]
    [InlineData(Shop)]
    [InlineData(Office)]
    public async Task SharesTheHandlersUntilAHostSaysOtherwise(string path)
    {
        await using var app = await Start(Host());

        Assert.Equal(200, await Ask(app, path, Token("shop")));
        Assert.Equal(200, await Ask(app, path, key: "right"));
        Assert.Equal(200, await Ask(app, path, Password("right")));
        Assert.Equal(401, await Ask(app, path, Token("office")));
    }

    [Theory]
    [InlineData(Shop, "shop", "right", 200)]
    [InlineData(Office, "shop", "right", 401)]
    [InlineData(Office, "office", "office", 200)]
    [InlineData(Shop, "office", "office", 401)]
    public async Task RefusesAtOneServiceWhatAnotherAccepts(
        string path, string audience, string secret, int status)
    {
        var builder = Host();
        Separate(builder);
        await using var app = await Start(builder);

        Assert.Equal(status, await Ask(app, path, Token(audience)));
        Assert.Equal(status, await Ask(app, path, key: secret));
        Assert.Equal(status, await Ask(app, path, Password(secret)));
    }

    [Theory]
    [InlineData(Shop, "storefront", 200)]
    [InlineData(Office, "storefront", 401)]
    [InlineData(Shop, "office", 401)]
    [InlineData(Office, "office", 200)]
    [InlineData(Shop, "shop", 401)]
    [InlineData(Office, "shop", 401)]
    public async Task SeparatesEveryServiceAHostNames(string path, string audience, int status)
    {
        var builder = Host();
        Separate(builder, "Shop", "storefront");
        Separate(builder);
        await using var app = await Start(builder);

        Assert.Equal(status, await Ask(app, path, Token(audience)));
        Assert.Equal(status, await Ask(app, path, key: audience == "shop" ? "right" : audience));
    }

    [Theory]
    [InlineData("office", "office", 200)]
    // Both schemes must be the service's own, or the shared ones, as the service is.
    [InlineData("shop", "office", 403)]
    [InlineData("office", "right", 403)]
    [InlineData("shop", "right", 401)]
    public async Task AsksEverySchemeRequiredTogetherOfTheServicesOwn(
        string audience, string key, int status)
    {
        var builder = Host();
        Separate(builder, "Shop", "office");
        await using var app = await Start(builder);

        Assert.Equal(status, await Ask(app, "/orders/both", Token(audience), key));
    }

    // The default signs a caller in before the policy asks the service's own handler, which alone
    // decides. Operations declaring no way to sign in still use the default, as documented.
    [Fact]
    public async Task RefusesASharedTokenWhereTheSharedSchemeIsTheDefault()
    {
        var builder = Host();
        builder.Services.AddAuthentication("BearerAuth");
        Separate(builder, "Shop", "storefront");
        await using var app = await Start(builder);

        Assert.Equal(401, await Ask(app, Shop, Token("shop")));
        Assert.Equal(200, await Ask(app, Shop, Token("storefront")));
        Assert.Equal(200, await Ask(app, Office, Token("shop")));
    }

    /// <summary>An operation that anyone may call signs in with the handlers of its own service too.</summary>
    [Theory]
    [InlineData(Shop, "right", true)]
    [InlineData(Office, "right", false)]
    [InlineData(Office, "office", true)]
    public async Task SignsInWithTheServicesOwnSchemeWhereAnyoneMayCall(string path, string key, bool signedIn)
    {
        var builder = Host();
        Separate(builder);
        bool? found = null;
        await using var app = builder.Build();
        app.Use(async (context, next) =>
        {
            await next(context);
            found = context.User.Identity?.IsAuthenticated;
        });
        app.UseCompanyApi();
        app.MapCompanyApi();
        await app.StartAsync();

        Assert.Equal(200, await Ask(app, path + "/open", key: key));
        await app.StopAsync();
        Assert.Equal(signedIn, found);
    }

    // As the documentation shows for a host that cannot set the section, whose name holds dots.
    [Fact]
    public async Task TakesTheSettingsOfASeparatedSchemeFromCode()
    {
        var builder = Host();
        builder.Services.SeparateCompanyAuthentication("Back.Office");
        builder.Services.Configure<JwtBearerOptions>("Back.Office.BearerAuth", options =>
        {
            options.TokenValidationParameters.ValidIssuer = Issuer;
            options.TokenValidationParameters.IssuerSigningKey = new SymmetricSecurityKey(Key);
            options.TokenValidationParameters.ValidAudiences = ["office"];
        });
        builder.Services.AddKeyedSingleton<IKeyValidator>("Back.Office.Key", new Accepts("office"));
        builder.Services.AddKeyedSingleton<IBasicAuthValidator>("Back.Office.BasicAuth", new Accepts("office"));
        await using var app = await Start(builder);

        Assert.Equal(200, await Ask(app, Office, Token("office")));
        Assert.Equal(401, await Ask(app, Office, Token("shop")));
    }

    // An authority and an audience, set in code, are enough to start.
    [Fact]
    public void StartsWithAnAuthorityAndAnAudienceSetInCode()
    {
        var builder = Host();
        builder.Services.SeparateCompanyAuthentication("Back.Office");
        builder.Services.Configure<JwtBearerOptions>("Back.Office.BearerAuth", options =>
        {
            options.Authority = "https://login.example.com";
            options.TokenValidationParameters.ValidAudiences = ["admin"];
        });
        builder.Services.AddKeyedSingleton<IKeyValidator>("Back.Office.Key", new Accepts("office"));
        builder.Services.AddKeyedSingleton<IBasicAuthValidator>("Back.Office.BasicAuth", new Accepts("office"));
        var app = builder.Build();

        app.MapCompanyApi();
    }

    [Fact]
    public async Task LeavesASchemeNoOtherServiceNamesAsItWas()
    {
        var builder = Host();
        Separate(builder);
        await using var app = await Start(builder);

        Assert.Equal(200, await Ask(app, "/users/audit", auditKey: "audit"));
        Assert.Equal(401, await Ask(app, "/users/audit", Token("office")));
    }

    // The order of the calls says nothing, and asking twice adds nothing.
    [Fact]
    public async Task TakesTheCallInAnyOrderAndTwice()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.SeparateCompanyAuthentication("Back.Office");
        builder.Services.SeparateCompanyAuthentication("Back.Office");
        Configure(builder, "BearerAuth", "shop");
        Configure(builder, "Back.Office.BearerAuth", "office");
        builder.Services.AddCompanyApi();
        builder.Services.AddSingleton(DispatchProxy.Create<IOrdersService, Unimplemented>());
        builder.Services.AddSingleton(DispatchProxy.Create<IUsersService, Unimplemented>());
        var shared = new Accepts("right");
        builder.Services.AddSingleton<IKeyValidator>(shared);
        builder.Services.AddSingleton<IBasicAuthValidator>(shared);
        builder.Services.AddSingleton<IApiKeyAuthValidator>(shared);
        builder.Services.AddKeyedSingleton<IKeyValidator>("Back.Office.Key", new Accepts("office"));
        builder.Services.AddKeyedSingleton<IBasicAuthValidator>("Back.Office.BasicAuth", new Accepts("office"));
        await using var app = await Start(builder);

        Assert.Equal(200, await Ask(app, Office, Token("office")));
        Assert.Equal(401, await Ask(app, Office, Token("shop")));
    }

    // A host that serves the routes itself is separated all the same.
    [Fact]
    public async Task SeparatesTheRoutesAHostMapsItself()
    {
        var builder = Host();
        Separate(builder);
        await using var app = builder.Build();
        app.UseCompanyApi();
#if CONTROLLERS
        app.MapControllers();
#else
        app.MapGroup("").MapOrdersEndpoints();
        app.MapGroup("").MapUsersEndpoints();
#endif
        await app.StartAsync();

        Assert.Equal(401, await Ask(app, Office, Token("shop")));
        Assert.Equal(200, await Ask(app, Office, Token("office")));
        Assert.Equal(200, await Ask(app, Shop, Token("shop")));
    }

    [Fact]
    public void DoesNotStartWithoutSayingWhoseTokensASeparatedServiceAccepts()
    {
        var builder = Host();
        builder.Services.SeparateCompanyAuthentication("Back.Office");
        builder.Services.AddKeyedSingleton<IKeyValidator>("Back.Office.Key", new Accepts("office"));
        builder.Services.AddKeyedSingleton<IBasicAuthValidator>("Back.Office.BasicAuth", new Accepts("office"));
        var app = builder.Build();

        var thrown = Assert.Throws<InvalidOperationException>(() => app.MapCompanyApi());

        Assert.Contains("Authentication:Schemes:Back.Office.BearerAuth", thrown.Message);
        Assert.DoesNotContain("Authentication:Schemes:BearerAuth", thrown.Message);
    }

    // It never falls back to the validator the other services share.
    [Fact]
    public void DoesNotStartWithoutTheValidatorsOfASeparatedService()
    {
        var builder = Host();
        builder.Services.SeparateCompanyAuthentication("Back.Office");
        Configure(builder, "Back.Office.BearerAuth", "office");
        builder.Services.AddKeyedSingleton<IBasicAuthValidator>("Back.Office.BasicAuth", new Accepts("office"));
        var app = builder.Build();

        var thrown = Assert.Throws<InvalidOperationException>(() => app.MapCompanyApi());

        Assert.Contains(
            "AddKeyedScoped<IKeyValidator, YourKeyValidator>(\"Back.Office.Key\")", thrown.Message);
        Assert.DoesNotContain("Back.Office.BasicAuth", thrown.Message);
    }

    [Theory]
    [InlineData("Office")]
    [InlineData("back.office")]
    public void RefusesAServiceThatSharesNoScheme(string name)
    {
        var thrown = Assert.Throws<ArgumentException>(
            () => new ServiceCollection().SeparateCompanyAuthentication(name));

        Assert.Contains("Shop, Back.Office", thrown.Message);
    }
}
