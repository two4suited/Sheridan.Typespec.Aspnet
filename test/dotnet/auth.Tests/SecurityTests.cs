using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Reflection;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Auth.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Xunit;

namespace Auth.Tests;

/// <summary>A judge of keys that fails, saying what it must not say to a caller.</summary>
public class FailingKeys : IApiKeyAuthValidator
{
    public const string Secret = "the connection string";

    public Task<ClaimsPrincipal?> ValidateAsync(string apiKey, CancellationToken cancellationToken) =>
        throw new InvalidOperationException(Secret);
}

/// <summary>What a security review asks of the routes, in both styles (issue 43).</summary>
public class SecurityTests
{
    private const string Issuer = "https://issuer.example.com";

    private const string Origin = "https://app.example.com";

    // Made for each run, so that no key is kept in the repository.
    private static readonly byte[] Key = RandomNumberGenerator.GetBytes(32);

    private static string Token(string role) =>
        new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = Issuer,
            Audience = "items",
            Claims = new Dictionary<string, object> { ["sub"] = "caller", ["role"] = role },
            Expires = DateTime.UtcNow.AddMinutes(5),
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(Key), SecurityAlgorithms.HmacSha256),
        });

    private static async Task<HttpResponseMessage> Send(
        HttpRequestMessage request, bool cors = false, Action<IServiceCollection>? also = null)
    {
        var builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { EnvironmentName = Environments.Production });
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
        builder.Services.AddCors(options => options.AddDefaultPolicy(
            policy => policy.WithOrigins(Origin).AllowAnyHeader().AllowAnyMethod()));
        also?.Invoke(builder.Services);
        await using var app = builder.Build();
        // Where a host is to put it.
        if (cors)
        {
            app.UseCors();
        }

        app.UseAuthApi();
        app.MapAuthApi();
        await app.StartAsync();
        using var client = new HttpClient { BaseAddress = new Uri(app.Urls.First()) };
        var response = await client.SendAsync(request);
        await response.Content.LoadIntoBufferAsync();
        return response;
    }

    private static HttpRequestMessage Write(string query, string body, string? token)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"/items/write{query}")
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json"),
        };
        if (token is not null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        return request;
    }

    // Nothing of a request is judged before its caller, who learns nothing of what it should hold.
    [Theory]
    [InlineData("?count=1", """{"name":"ok"}""")]
    [InlineData("?count=1", "not json")]
    [InlineData("?count=1", """{"name":"too long"}""")]
    [InlineData("?count=99", """{"name":"ok"}""")]
    [InlineData("?count=many", """{"name":"ok"}""")]
    [InlineData("", "")]
    public async Task JudgesTheCallerBeforeTheValues(string query, string body)
    {
        using var unknown = await Send(Write(query, body, null));
        using var refused = await Send(Write(query, body, Token("reader")));

        Assert.Equal(401, (int)unknown.StatusCode);
        Assert.Equal(403, (int)refused.StatusCode);
        var said = await unknown.Content.ReadAsStringAsync() + await refused.Content.ReadAsStringAsync();
        Assert.DoesNotContain("name", said, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("count", said, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task ChecksTheValuesOfACallerLetIn()
    {
        using var response = await Send(Write("?count=99", """{"name":"ok"}""", Token("admin")));

        Assert.Equal(400, (int)response.StatusCode);
    }

    [Fact]
    public async Task SaysNothingOfAValidatorThatFails()
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/items/by-header");
        request.Headers.Add("x-api-key", "any");

        using var response = await Send(
            request, also: services => services.AddScoped<IApiKeyAuthValidator, FailingKeys>());

        Assert.Equal(500, (int)response.StatusCode);
        Assert.DoesNotContain(FailingKeys.Secret, await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData(null, 401)]
    [InlineData("reader", 403)]
    public async Task LetsABrowserReadARefusalWhenCorsComesFirst(string? role, int status)
    {
        var request = Write("?count=1", """{"name":"ok"}""", role is null ? null : Token(role));
        request.Headers.Add("Origin", Origin);

        using var response = await Send(request, cors: true);

        Assert.Equal(status, (int)response.StatusCode);
        Assert.Equal(Origin, Assert.Single(response.Headers.GetValues("Access-Control-Allow-Origin")));
    }

    // A browser sends no credentials with a preflight.
    [Fact]
    public async Task AnswersAPreflightWithoutASignIn()
    {
        var request = new HttpRequestMessage(HttpMethod.Options, "/items/write");
        request.Headers.Add("Origin", Origin);
        request.Headers.Add("Access-Control-Request-Method", "POST");
        request.Headers.Add("Access-Control-Request-Headers", "authorization,content-type");

        using var response = await Send(request, cors: true);

        Assert.Equal(204, (int)response.StatusCode);
        Assert.Equal(Origin, Assert.Single(response.Headers.GetValues("Access-Control-Allow-Origin")));
    }
}
