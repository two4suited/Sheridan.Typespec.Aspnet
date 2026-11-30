using System;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace Closed.Tests;

/// <summary>A service that is never implemented.</summary>
public class NoNotes : DispatchProxy
{
    protected override object? Invoke(MethodInfo? method, object?[]? args) =>
        throw new NotImplementedException();
}

/// <summary>A scheme of a host: whoever names a role in a header is signed in with it.</summary>
public class HeaderHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        string? role = Request.Headers["x-role"];
        if (role is null)
        {
            return Task.FromResult(AuthenticateResult.NoResult());
        }

        var identity = new ClaimsIdentity([new Claim(ClaimTypes.Role, role)], Scheme.Name);
        return Task.FromResult(AuthenticateResult.Success(
            new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
    }
}

/// <summary>A scheme that knows nobody, so that only another can let a caller in.</summary>
public class NobodyHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync() =>
        Task.FromResult(AuthenticateResult.NoResult());
}

/// <summary>A spec that declares no way to sign in. Both styles are tested with these.</summary>
public class ClosedTests
{
    private static WebApplication Build(Action<IServiceCollection> register)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddClosedApi();
        builder.Services.AddSingleton(DispatchProxy.Create<INotesService, NoNotes>());
        register(builder.Services);
        var app = builder.Build();
        app.UseClosedApi();
        return app;
    }

    private static void Header(AuthenticationBuilder builder, string name) =>
        builder.AddScheme<AuthenticationSchemeOptions, HeaderHandler>(name, _ => { });

    // Whether the host calls Map...Api() or serves the routes itself.
    private static async Task Refuses(Action<IServiceCollection> register)
    {
        await using var mapped = Build(register);
        Names(Assert.Throws<InvalidOperationException>(() => mapped.MapClosedApi()));

        await using var own = Build(register);
        MapRoutes(own);
        Names(await Assert.ThrowsAsync<InvalidOperationException>(() => own.StartAsync()));
    }

    private static void Names(InvalidOperationException thrown)
    {
        Assert.Contains("Spec.Closed.Notes.list", thrown.Message);
        Assert.Contains("@useAuth(NoAuth)", thrown.Message);
        Assert.DoesNotContain("Spec.Closed.Notes.open", thrown.Message);
    }

    private static void MapRoutes(WebApplication app)
    {
#if CONTROLLERS
        app.MapControllers();
#else
        app.MapGroup("").MapNotesEndpoints();
#endif
    }

    [Fact]
    public Task DoesNotStartWithoutAWayToSignIn() => Refuses(_ => { });

    [Fact]
    public Task DoesNotStartWithSeveralSchemesAndNoDefault() =>
        Refuses(services =>
        {
            var builder = services.AddAuthentication();
            Header(builder, "One");
            Header(builder, "Two");
        });

    // The only scheme of a host is its default.
    [Theory]
    [InlineData("/notes", null, 401)]
    [InlineData("/notes", "reader", 200)]
    [InlineData("/notes/admin", null, 401)]
    [InlineData("/notes/admin", "reader", 403)]
    [InlineData("/notes/admin", "admin", 200)]
    [InlineData("/notes/open", null, 200)]
    public Task JudgesCallersByTheOnlyScheme(string path, string? role, int status) =>
        Judges(services => Header(services.AddAuthentication(), "One"), path, role, status);

    [Theory]
    [InlineData("/notes", null, 401)]
    [InlineData("/notes", "reader", 200)]
    [InlineData("/notes/open", null, 200)]
    public Task JudgesCallersByTheDefaultScheme(string path, string? role, int status) =>
        Judges(
            services =>
            {
                var builder = services.AddAuthentication("Two");
                builder.AddScheme<AuthenticationSchemeOptions, NobodyHandler>("One", _ => { });
                Header(builder, "Two");
                services.AddAuthorizationBuilder().SetFallbackPolicy(
                    new AuthorizationPolicyBuilder().RequireAssertion(_ => false).Build());
            },
            path,
            role,
            status);

    private static async Task Judges(
        Action<IServiceCollection> register, string path, string? role, int status)
    {
        await using var app = Build(register);
        app.MapClosedApi();
        await app.StartAsync();
        using var client = new HttpClient { BaseAddress = new Uri(app.Urls.First()) };
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (role is not null)
        {
            request.Headers.Add("x-role", role);
        }

        using var response = await client.SendAsync(request);

        // The service says it is not implemented, which only a caller let in hears.
        var answered = (int)response.StatusCode;
        Assert.Equal(status, answered == 501 ? 200 : answered);
        if (status is 401 or 403)
        {
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        }
    }
}
