using System;
using System.Linq;
using System.Net.Http;
using System.Security.Claims;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Auth.Authentication;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Auth.Tests;

/// <summary>Accepts the credential "right", and says who else it was asked about.</summary>
public sealed class Validators
    : IApiKeyAuthValidator, IQueryKeyValidator, ICookieKeyValidator, IBasicAuthValidator, ISharedAccessKeyValidator
{
    private static ClaimsPrincipal Caller(string name, string? type = "test") =>
        new(new ClaimsIdentity([new Claim(ClaimTypes.Name, name)], type));

    private static Task<ClaimsPrincipal?> Judge(string key) =>
        Task.FromResult<ClaimsPrincipal?>(key switch
        {
            "right" => Caller("caller"),
            // Names someone, but signs nobody in.
            "unsigned" => Caller("caller", null),
            _ => null,
        });

    Task<ClaimsPrincipal?> IApiKeyAuthValidator.ValidateAsync(string apiKey, CancellationToken cancellationToken) =>
        Judge(apiKey);

    Task<ClaimsPrincipal?> IQueryKeyValidator.ValidateAsync(string apiKey, CancellationToken cancellationToken) =>
        Judge(apiKey);

    Task<ClaimsPrincipal?> ICookieKeyValidator.ValidateAsync(string apiKey, CancellationToken cancellationToken) =>
        Judge(apiKey);

    Task<ClaimsPrincipal?> IBasicAuthValidator.ValidateAsync(
        string userName, string password, CancellationToken cancellationToken) =>
        Task.FromResult<ClaimsPrincipal?>(
            password == "p:w" ? Caller(userName) : null);

    Task<ClaimsPrincipal?> ISharedAccessKeyValidator.ValidateAsync(
        string credentials, CancellationToken cancellationToken) =>
        Judge(credentials);

    public static void Add(IServiceCollection services)
    {
        services.AddSingleton<IApiKeyAuthValidator, Validators>();
        services.AddSingleton<IQueryKeyValidator, Validators>();
        services.AddSingleton<ICookieKeyValidator, Validators>();
        services.AddSingleton<IBasicAuthValidator, Validators>();
        services.AddSingleton<ISharedAccessKeyValidator, Validators>();
    }
}

public class CredentialTests
{
    private static async Task<(string Who, string Challenge)> Ask(
        string scheme, string path = "/who", params (string Name, string Value)[] headers)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Configuration["Authentication:Schemes:BearerAuth:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:BearerAuth:ValidAudiences:0"] = "items";
        builder.Configuration["Authentication:Schemes:Scoped:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:Scoped:ValidAudiences:0"] = "items";
        Declared.Policies(builder.Services);
        builder.Services.AddAuthApi();
        builder.Services.AddSingleton(System.Reflection.DispatchProxy.Create<IItemsService, NoItems>());
        Validators.Add(builder.Services);
        await using var app = builder.Build();
        app.UseAuthApi();
        app.MapGet("/who", async context =>
        {
            var result = await context.AuthenticateAsync(scheme);
            await context.Response.WriteAsync(
                result.Succeeded ? result.Principal!.Identity!.Name! : result.None ? "none" : "refused");
        });
        app.MapGet("/challenge", context => context.ChallengeAsync(scheme));
        app.MapAuthApi();
        await app.StartAsync();
        using var client = new HttpClient(new HttpClientHandler { UseCookies = false })
        {
            BaseAddress = new Uri(app.Urls.First()),
        };
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        foreach (var (name, value) in headers)
        {
            request.Headers.TryAddWithoutValidation(name, value);
        }

        using var response = await client.SendAsync(request);
        if (path.StartsWith("/challenge", StringComparison.Ordinal))
        {
            Assert.Equal(401, (int)response.StatusCode);
        }

        return (await response.Content.ReadAsStringAsync(), response.Headers.WwwAuthenticate.ToString());
    }

    [Theory]
    [InlineData("right", "caller")]
    [InlineData("wrong", "refused")]
    [InlineData("unsigned", "refused")]
    [InlineData("", "none")]
    public async Task ReadsAKeyFromAHeader(string key, string who) =>
        Assert.Equal(who, (await Ask("ApiKeyAuth", headers: ("x-api-key", key))).Who);

    [Theory]
    [InlineData("/who?key=right", "caller")]
    [InlineData("/who?key=wrong", "refused")]
    [InlineData("/who?key=right&key=right", "refused")]
    [InlineData("/who", "none")]
    public async Task ReadsAKeyFromTheQuery(string path, string who) =>
        Assert.Equal(who, (await Ask("QueryKey", path)).Who);

    /// <summary>The key is no part of a record or model that takes the names of the query.</summary>
    [Theory]
    [InlineData("/items/filtered?a=1&b=2&KEY=right", "a=1,b=2")]
    [InlineData("/items/filtered?key=right", "null")]
    [InlineData("/items/sized?key=right", "null")]
    [InlineData("/items/sized?size=3&key=right", "Sized { Size = 3 }")]
    public async Task KeepsTheKeyOutOfWhatTakesTheQuery(string path, string expected)
    {
        NoItems.Filter = null;
        await Ask("QueryKey", path);
        Assert.Equal(expected, NoItems.Filter);
    }

    [Theory]
    [InlineData("session=right", "caller")]
    [InlineData("session=wrong", "refused")]
    [InlineData("other=right", "none")]
    [InlineData("session=right; session=wrong", "refused")]
    [InlineData("session=wrong; session=right", "refused")]
    public async Task ReadsAKeyFromACookie(string cookie, string who) =>
        Assert.Equal(who, (await Ask("CookieKey", headers: ("Cookie", cookie))).Who);

    private static string Basic(string text) => "Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes(text));

    [Fact]
    public async Task SplitsBasicCredentialsAtTheFirstColon() =>
        Assert.Equal("ann", (await Ask("BasicAuth", headers: ("Authorization", Basic("ann:p:w")))).Who);

    [Theory]
    [InlineData("ann:wrong", "refused")]
    [InlineData("no colon", "refused")]
    public async Task RefusesOtherBasicCredentials(string text, string who) =>
        Assert.Equal(who, (await Ask("BasicAuth", headers: ("Authorization", Basic(text)))).Who);

    [Theory]
    [InlineData("Basic !!!", "refused")]
    // Bytes that are not UTF-8.
    [InlineData("Basic /zpw", "refused")]
    [InlineData("Bearer abc", "none")]
    public async Task ReadsOnlyReadableBasicCredentials(string header, string who) =>
        Assert.Equal(who, (await Ask("BasicAuth", headers: ("Authorization", header))).Who);

    [Fact]
    public async Task AsksForBasicCredentials() =>
        Assert.Equal(
            "Basic realm=\"BasicAuth\", charset=\"UTF-8\"",
            (await Ask("BasicAuth", "/challenge")).Challenge);

    [Theory]
    [InlineData("SharedAccessKey right", "caller")]
    [InlineData("sharedaccesskey right", "caller")]
    [InlineData("SharedAccessKey wrong", "refused")]
    [InlineData("SharedAccessKey unsigned", "refused")]
    [InlineData("SharedAccessKey ", "refused")]
    [InlineData("SharedAccessKey", "refused")]
    [InlineData("sharedaccesskey", "refused")]
    [InlineData("SharedAccessKeys right", "none")]
    [InlineData("Bearer right", "none")]
    public async Task ReadsCredentialsOfAnotherHttpScheme(string header, string who) =>
        Assert.Equal(who, (await Ask("SharedAccessKey", headers: ("Authorization", header))).Who);

    [Fact]
    public async Task RefusesASecondAuthorizationHeaderWithOtherHttpCredentials() =>
        Assert.Equal(
            "refused",
            (await Ask("SharedAccessKey", headers: [("Authorization", "SharedAccessKey right"), ("Authorization", "Bearer x")])).Who);

    [Fact]
    public async Task AsksForCredentialsOfAnotherHttpScheme() =>
        Assert.Equal("SharedAccessKey", (await Ask("SharedAccessKey", "/challenge")).Challenge);

#if STUBS
    /// <summary>The stubs of a new host refuse every credential.</summary>
    [Fact]
    public async Task RefusesEverythingUntilWritten()
    {
        var token = CancellationToken.None;

        Assert.Null(await new global::Auth.Api.Authentication.ApiKeyAuthValidator().ValidateAsync("right", token));
        Assert.Null(await new global::Auth.Api.Authentication.QueryKeyValidator().ValidateAsync("right", token));
        Assert.Null(await new global::Auth.Api.Authentication.CookieKeyValidator().ValidateAsync("right", token));
        Assert.Null(await new global::Auth.Api.Authentication.BasicAuthValidator().ValidateAsync("ann", "p:w", token));
        Assert.Null(await new global::Auth.Api.Authentication.SharedAccessKeyValidator().ValidateAsync("right", token));
    }
#endif
}
