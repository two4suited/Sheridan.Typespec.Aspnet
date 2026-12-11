using System;
using System.Collections.Generic;
using System.Net;
using System.Threading;
using System.Threading.Tasks;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Services.Requests;
using Xunit;

namespace Services.Tests;

public class ServiceTests
{
    private sealed class Widgets : IWidgetsService
    {
        public Task<WidgetsReadResult> ReadAsync(
            string id, int? limit, Order order, string? ifMatch, DateTimeOffset? since,
            string[]? tags, CancellationToken cancellationToken) =>
            Task.FromResult<WidgetsReadResult>(id switch
            {
                "missing" => new WidgetsReadResult.NotFound(new Problem { Message = "missing" }),
                "busy" => new WidgetsReadResult.Conflict(new Problem { Message = "busy" }),
                _ => new WidgetsReadResult.Ok(new Widget { Id = id, Name = "w" }, "v1"),
            });

        public Task<WidgetsCreateResult> CreateAsync(
            WidgetCreate widget, CancellationToken cancellationToken) =>
            Task.FromResult<WidgetsCreateResult>(
                new WidgetsCreateResult.ClientError(422, new Problem { Message = widget.Name }));

        public Task<WidgetsRemoveResult> RemoveAsync(string id, CancellationToken cancellationToken) =>
            Task.FromResult<WidgetsRemoveResult>(new WidgetsRemoveResult.NoContent());

        public Task<WidgetsSearchResult> SearchAsync(
            string? cancellationToken2, string? @class, WidgetsSearchRequest body,
            CancellationToken cancellationToken) =>
            throw new NotSupportedException();

        [Obsolete]
        public Task<WidgetsOldResult> OldAsync(CancellationToken cancellationToken) =>
            throw new NotSupportedException();

        public Task<WidgetsUpdateResult> UpdateAsync(
            string id, WidgetMergePatchUpdate patch, CancellationToken cancellationToken) =>
            throw new NotSupportedException();
    }

    // Every case and no other arm: with warnings as errors, a missing case stops the build.
    private static int Status(WidgetsReadResult result) => result switch
    {
        WidgetsReadResult.Ok => 200,
        WidgetsReadResult.NotFound => 404,
#if !MISSING_CASE
        WidgetsReadResult.Conflict => 409,
#endif
    };

    [Theory]
    [InlineData("a", 200)]
    [InlineData("missing", 404)]
    [InlineData("busy", 409)]
    public async Task KeepsStatusesThatShareAPayloadApart(string id, int status)
    {
        IWidgetsService service = new Widgets();

        var result = await service.ReadAsync(
            id, null, Order.Name, null, null, null, CancellationToken.None);

        Assert.Equal(status, Status(result));
    }

    [Fact]
    public async Task CarriesTheStatusOfARange()
    {
        var result = await new Widgets().CreateAsync(
            new WidgetCreate { Name = "n" }, CancellationToken.None);

        var code = result switch
        {
            WidgetsCreateResult.Created => 201,
            WidgetsCreateResult.ClientError error => error.StatusCode,
            WidgetsCreateResult.Default other => other.StatusCode,
        };
        Assert.Equal(422, code);
    }

    // What a developer writes to test a service that needs the request.
    private sealed class FakeRequest : IRequestContext
    {
        public ClaimsPrincipal User { get; init; } = new();

        public IReadOnlyDictionary<string, IReadOnlyList<string>> Headers { get; init; } =
            new Dictionary<string, IReadOnlyList<string>>();

        public string TraceIdentifier => "trace";

        public string Method => "GET";

        public string Path => "/";

        public string PathAndQuery => "/";

        public IPAddress? ClientAddress => null;

        public List<(string, string)> Added { get; } = [];

        public void AddResponseHeader(string name, string value) => Added.Add((name, value));
    }

    [Fact]
    public void CanBeFaked()
    {
        var fake = new FakeRequest();

        ((IRequestContext)fake).AddResponseHeader("x-a", "1");

        Assert.Equal(("x-a", "1"), Assert.Single(fake.Added));
    }

    [Fact]
    public void ReadsTheCurrentRequestForEachScope()
    {
        using var provider = new ServiceCollection().AddRequestContext().BuildServiceProvider(true);
        var http = new DefaultHttpContext { TraceIdentifier = "t1" };
        http.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", "ann")], "test"));
        http.Request.Method = "POST";
        http.Request.PathBase = "/api";
        http.Request.Path = "/widgets";
        http.Request.Headers.Append("X-Tenant", new[] { "a", "b" });
        http.Connection.RemoteIpAddress = IPAddress.Loopback;
        provider.GetRequiredService<IHttpContextAccessor>().HttpContext = http;

        using var scope = provider.CreateScope();
        var request = scope.ServiceProvider.GetRequiredService<IRequestContext>();
        request.AddResponseHeader("x-trace", request.TraceIdentifier);

        Assert.Equal("ann", request.User.FindFirst("sub")!.Value);
        Assert.Equal("POST", request.Method);
        Assert.Equal("/api/widgets", request.Path);
        Assert.Equal(new[] { "a", "b" }, request.Headers["x-tenant"]);
        Assert.Equal(IPAddress.Loopback, request.ClientAddress);
        Assert.Equal("t1", http.Response.Headers["x-trace"]);
    }

    [Fact]
    public void RefusesToReadOutsideARequest()
    {
        using var provider = new ServiceCollection().AddRequestContext().BuildServiceProvider();
        using var scope = provider.CreateScope();
        var request = scope.ServiceProvider.GetRequiredService<IRequestContext>();

        Assert.Throws<InvalidOperationException>(() => request.Method);
    }

    [Fact]
    public void ShowsOnlyTheCurrentRequestToALongLivedHolder()
    {
        using var provider = new ServiceCollection().AddRequestContext().BuildServiceProvider();
        var accessor = provider.GetRequiredService<IHttpContextAccessor>();
        using var scope = provider.CreateScope();
        var held = scope.ServiceProvider.GetRequiredService<IRequestContext>();

        // The server may use one context object for one request after another.
        var http = new DefaultHttpContext();
        accessor.HttpContext = http;
        http.Request.Headers["x-user"] = "ann";
        Assert.Equal("ann", held.Headers["x-user"][0]);
        http.Request.Headers["x-user"] = "bob";
        Assert.Equal("bob", held.Headers["x-user"][0]);
    }

    private sealed record Document(string Owner);

    private sealed class OwnerRequirement : IAuthorizationRequirement;

    // What a developer writes: a handler for the type of the object a service loads.
    private sealed class OwnerHandler : AuthorizationHandler<OwnerRequirement, Document>
    {
        protected override Task HandleRequirementAsync(
            AuthorizationHandlerContext context, OwnerRequirement requirement, Document resource)
        {
            if (context.User.FindFirst("sub")?.Value == resource.Owner)
            {
                context.Succeed(requirement);
            }

            return Task.CompletedTask;
        }
    }

    private static ServiceProvider Authorizing() =>
        new ServiceCollection()
            .AddLogging()
            .AddAuthorization(options =>
                options.AddPolicy("Owner", policy => policy.AddRequirements(new OwnerRequirement())))
            .AddSingleton<IAuthorizationHandler, OwnerHandler>()
            .AddRequestContext()
            .BuildServiceProvider();

    [Fact]
    public async Task EvaluatesAPolicyAgainstALoadedObject()
    {
        using var provider = Authorizing();
        provider.GetRequiredService<IHttpContextAccessor>().HttpContext = new DefaultHttpContext
        {
            RequestServices = provider,
            User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", "ann")], "test")),
        };

        using var scope = provider.CreateScope();
        var authorizer = scope.ServiceProvider.GetRequiredService<IResourceAuthorizer>();

        Assert.True(await authorizer.AuthorizeAsync(new Document("ann"), "Owner"));
        Assert.False(await authorizer.AuthorizeAsync(new Document("bob"), "Owner"));
        await Assert.ThrowsAsync<InvalidOperationException>(
            () => authorizer.AuthorizeAsync(new Document("ann"), "Missing"));
    }

    [Fact]
    public async Task RefusesAPolicyThatNamesAuthenticationSchemes()
    {
        using var provider = new ServiceCollection()
            .AddLogging()
            .AddAuthorization(options => options.AddPolicy(
                "Other", policy => policy.AddAuthenticationSchemes("Other").RequireAssertion(_ => true)))
            .AddRequestContext()
            .BuildServiceProvider();
        provider.GetRequiredService<IHttpContextAccessor>().HttpContext =
            new DefaultHttpContext { RequestServices = provider };

        using var scope = provider.CreateScope();
        var authorizer = scope.ServiceProvider.GetRequiredService<IResourceAuthorizer>();

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => authorizer.AuthorizeAsync(new Document("ann"), "Other"));
    }

    [Fact]
    public async Task RefusesToAuthorizeOutsideARequest()
    {
        using var provider = Authorizing();
        using var scope = provider.CreateScope();
        var authorizer = scope.ServiceProvider.GetRequiredService<IResourceAuthorizer>();

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => authorizer.AuthorizeAsync(new Document("ann"), "Owner"));
    }
}
