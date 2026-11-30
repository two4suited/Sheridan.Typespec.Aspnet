using System;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Mixed.Authentication;
using Xunit;

namespace Mixed.Tests;

/// <summary>A service that is never implemented.</summary>
public class NoReports : DispatchProxy
{
    protected override object? Invoke(MethodInfo? method, object?[]? args) =>
        throw new NotImplementedException();
}

/// <summary>Accepts the key "right".</summary>
public class Keys : IApiKeyAuthValidator
{
    public Task<ClaimsPrincipal?> ValidateAsync(string apiKey, CancellationToken cancellationToken) =>
        Task.FromResult(apiKey == "right" ? new ClaimsPrincipal(new ClaimsIdentity("key")) : null);
}

/// <summary>
/// A spec that declares a way to sign in for some operations only. Both styles are tested with
/// these.
/// </summary>
public class MixedTests
{
    private static WebApplication Build(Action<IServiceCollection> register)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddMixedApi();
        builder.Services.AddSingleton(DispatchProxy.Create<IReportsService, NoReports>());
        builder.Services.AddSingleton<IApiKeyAuthValidator, Keys>();
        register(builder.Services);
        var app = builder.Build();
        app.UseMixedApi();
        return app;
    }

    // ASP.NET Core would take the only scheme as the default.
    [Fact]
    public void DoesNotStartWithTheSchemeOfOtherOperationsUnnamed()
    {
        var app = Build(_ => { });

        Names(Assert.Throws<InvalidOperationException>(() => app.MapMixedApi()));
    }

    [Fact]
    public async Task DoesNotStartSoWhereTheHostMapsTheRoutes()
    {
        await using var app = Build(_ => { });
        MapRoutes(app);

        Names(await Assert.ThrowsAsync<InvalidOperationException>(() => app.StartAsync()));
    }

    private static void Names(InvalidOperationException thrown)
    {
        Assert.Contains("Spec.Mixed.Reports.plain", thrown.Message);
        Assert.DoesNotContain("Spec.Mixed.Reports.keyed", thrown.Message);
    }

    // Schemes can change while the app runs, so each call asks too. The check at startup is taken
    // out here, to reach what a call makes of such a scheme.
    [Theory]
    [InlineData("/reports/plain", 403)]
    [InlineData("/reports/keyed", 200)]
    public async Task TakesNoUnnamedSchemeOfOtherOperationsAtACall(string path, int status)
    {
        await using var app = Build(services => services.Remove(services.Single(
            service => service.ImplementationType?.Name == "AuthorizationStartupCheck")));
        MapRoutes(app);
        await app.StartAsync();
        using var client = new HttpClient { BaseAddress = new Uri(app.Urls.First()) };
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Add("x-api-key", "right");

        using var response = await client.SendAsync(request);

        var answered = (int)response.StatusCode;
        Assert.Equal(status, answered == 501 ? 200 : answered);
    }

    private static void MapRoutes(WebApplication app)
    {
#if CONTROLLERS
        app.MapControllers();
#else
        app.MapGroup("").MapReportsEndpoints();
#endif
    }

    [Theory]
    [InlineData("/reports/plain", null, 401)]
    [InlineData("/reports/plain", "right", 200)]
    [InlineData("/reports/keyed", "right", 200)]
    [InlineData("/reports/keyed", "wrong", 401)]
    public async Task TakesTheSchemeTheHostNames(string path, string? key, int status)
    {
        await using var app = Build(services => services.AddAuthentication("ApiKeyAuth"));
        app.MapMixedApi();
        await app.StartAsync();
        using var client = new HttpClient { BaseAddress = new Uri(app.Urls.First()) };
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (key is not null)
        {
            request.Headers.Add("x-api-key", key);
        }

        using var response = await client.SendAsync(request);

        // The service says it is not implemented, which only a caller let in hears.
        var answered = (int)response.StatusCode;
        Assert.Equal(status, answered == 501 ? 200 : answered);
    }
}
