using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Xunit;

namespace Auth.Tests;

/// <summary>A service that implements nothing, but keeps the filter it is given.</summary>
public class NoItems : DispatchProxy
{
    /// <summary>The filter the service was given last, which only one test sends.</summary>
    public static string? Filter { get; set; }

    protected override object? Invoke(MethodInfo? method, object?[]? args)
    {
        if (method!.Name is "FilteredAsync" or "SizedAsync")
        {
            Filter = args![0] switch
            {
                null => "null",
                Dictionary<string, string> pairs =>
                    string.Join(",", pairs.OrderBy(pair => pair.Key).Select(pair => $"{pair.Key}={pair.Value}")),
                var other => other.ToString(),
            };
        }

        throw new NotImplementedException();
    }
}

public class AuthenticationTests
{
    private const string Issuer = "https://issuer.example.com";

    private const string Audience = "items";

    private const string Section = "Authentication:Schemes:BearerAuth";

    // Made for each run, so that no key is kept in the repository.
    private static readonly byte[] Key = RandomNumberGenerator.GetBytes(32);

    private static WebApplication Build(params (string Name, string? Value)[] settings)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Configuration.AddInMemoryCollection(
            settings.ToDictionary(setting => setting.Name, setting => setting.Value));
        builder.Configuration["Authentication:Schemes:Scoped:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:Scoped:ValidAudiences:0"] = "items";
        Declared.Policies(builder.Services);
        builder.Services.AddAuthApi();
        builder.Services.AddSingleton(DispatchProxy.Create<IItemsService, NoItems>());
        Validators.Add(builder.Services);
        var app = builder.Build();
        app.UseAuthApi();
        return app;
    }

    private static string Token(
        byte[]? key = null, string issuer = Issuer, string audience = Audience, int minutes = 5) =>
        new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = issuer,
            Audience = audience,
            Claims = new Dictionary<string, object> { ["sub"] = "caller" },
            IssuedAt = DateTime.UtcNow.AddHours(-1),
            NotBefore = DateTime.UtcNow.AddHours(-1),
            Expires = DateTime.UtcNow.AddMinutes(minutes),
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(key ?? Key), SecurityAlgorithms.HmacSha256),
        });

    /// <summary>Whether the generated scheme signs in the caller of a request.</summary>
    private static async Task<bool> SignsIn(string? token)
    {
        await using var app = Build(
            ($"{Section}:ValidIssuer", Issuer),
            ($"{Section}:ValidAudiences:0", Audience),
            ($"{Section}:SigningKeys:0:Issuer", Issuer),
            ($"{Section}:SigningKeys:0:Value", Convert.ToBase64String(Key)));
        app.MapGet("/who", async context =>
        {
            var result = await context.AuthenticateAsync("BearerAuth");
            await context.Response.WriteAsync(result.Succeeded ? "yes" : "no");
        });
        app.MapAuthApi();
        await app.StartAsync();
        using var client = new HttpClient { BaseAddress = new Uri(app.Urls.First()) };
        using var request = new HttpRequestMessage(HttpMethod.Get, "/who");
        if (token is not null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        using var response = await client.SendAsync(request);
        return await response.Content.ReadAsStringAsync() == "yes";
    }

    [Fact]
    public async Task AcceptsAValidToken() => Assert.True(await SignsIn(Token()));

    [Fact]
    public async Task RejectsNoToken() => Assert.False(await SignsIn(null));

    [Fact]
    public async Task RejectsWhatIsNoToken() => Assert.False(await SignsIn("nonsense"));

    [Fact]
    public async Task RejectsAnotherKey() =>
        Assert.False(await SignsIn(Token(RandomNumberGenerator.GetBytes(32))));

    [Fact]
    public async Task RejectsAnotherIssuer() =>
        Assert.False(await SignsIn(Token(issuer: "https://other.example.com")));

    [Fact]
    public async Task RejectsAnotherAudience() =>
        Assert.False(await SignsIn(Token(audience: "other")));

    [Fact]
    public async Task RejectsAnExpiredToken() => Assert.False(await SignsIn(Token(minutes: -30)));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    public async Task DoesNotStartWithoutConfiguration(string? authority)
    {
        await using var app = Build(($"{Section}:Authority", authority));

        var thrown = Assert.Throws<InvalidOperationException>(() => app.MapAuthApi());

        Assert.Contains(Section, thrown.Message);
    }

    [Fact]
    public async Task StartsWithAnAuthorityAndAnAudience()
    {
        await using var app = Build(
            ($"{Section}:Authority", "https://login.example.com"),
            ($"{Section}:ValidAudiences:0", Audience));

        app.MapAuthApi();
    }

    // Each of these would refuse every token.
    [Theory]
    [InlineData("Audience")]
    [InlineData("Issuer")]
    [InlineData("Keys")]
    public async Task DoesNotStartWithoutPartOfTheConfiguration(string left)
    {
        var settings = new List<(string Name, string? Value)>();
        if (left != "Audience")
        {
            settings.Add(($"{Section}:ValidAudiences:0", Audience));
        }

        if (left != "Issuer")
        {
            settings.Add(($"{Section}:ValidIssuer", Issuer));
        }

        if (left != "Keys")
        {
            settings.Add(($"{Section}:SigningKeys:0:Issuer", Issuer));
            settings.Add(($"{Section}:SigningKeys:0:Value", Convert.ToBase64String(Key)));
        }

        await using var app = Build([.. settings]);

        Assert.Throws<InvalidOperationException>(() => app.MapAuthApi());
    }
}
