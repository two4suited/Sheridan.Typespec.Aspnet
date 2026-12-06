using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Auth.Tests;

/// <summary>
/// An operation signed in to with a cookie, which a browser sends from other sites too. Both
/// styles are tested with these (see compile-samples).
/// </summary>
public class CrossSiteTests
{
    private static async Task<int> Ask(
        string path, string? site, string? name, string value, string method = "GET")
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Configuration["Authentication:Schemes:BearerAuth:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:BearerAuth:ValidAudiences:0"] = "items";
        builder.Configuration["Authentication:Schemes:Scoped:Authority"] = "https://login.example.com";
        builder.Configuration["Authentication:Schemes:Scoped:ValidAudiences:0"] = "items";
        Declared.Policies(builder.Services);
        builder.Services.AddAuthApi();
        builder.Services.AddSingleton(DispatchProxy.Create<IItemsService, NoItems>());
        Validators.Add(builder.Services);
        await using var app = builder.Build();
        app.UseAuthApi();
        app.MapAuthApi();
        await app.StartAsync();
        using var client = new HttpClient(new HttpClientHandler { UseCookies = false })
        {
            BaseAddress = new System.Uri(app.Urls.First()),
        };
        using var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (name is not null)
        {
            Assert.True(request.Headers.TryAddWithoutValidation(name, value));
        }
        if (site is not null)
        {
            request.Headers.Add("Sec-Fetch-Site", site);
        }

        using var response = await client.SendAsync(request);
        return (int)response.StatusCode;
    }

    // The service answers 501 to a caller who reaches it.
    [Theory]
    [InlineData(null, 501)]
    [InlineData("same-origin", 501)]
    [InlineData("none", 501)]
    [InlineData("same-site", 403)]
    [InlineData("cross-site", 403)]
    public async Task RefusesAnotherSiteACookieKey(string? site, int status) =>
        Assert.Equal(status, await Ask("/items/by-cookie", site, "Cookie", "session=right"));

    // Without the cookie there is nothing a browser added, so the request is only unsigned.
    [Fact]
    public async Task LeavesARequestWithoutTheCookieToTheSignIn() =>
        Assert.Equal(401, await Ask("/items/by-cookie", "cross-site", "Cookie", "other=right"));

    // Anyone may call, with or without the cookie, so only the check decides.
    [Theory]
    [InlineData(null)]
    [InlineData("other=right")]
    [InlineData("sessions=right")]
    [InlineData("other=session")]
    [InlineData("my-session=right")]
    public async Task AcceptsAnotherSiteWithoutTheCookie(string? cookie) =>
        Assert.Equal(
            501,
            await Ask("/items/open-cookie", "cross-site", cookie is null ? null : "Cookie", cookie ?? ""));

    // A form of another site can send a POST without a body, so any cookie has it judged.
    [Theory]
    [InlineData(null, 501)]
    [InlineData("other=right", 403)]
    [InlineData("session=right", 403)]
    public async Task JudgesAPostOfAnotherSiteThatHoldsAnyCookie(string? cookie, int status) =>
        Assert.Equal(
            status,
            await Ask(
                "/items/open-cookie", "cross-site", cookie is null ? null : "Cookie", cookie ?? "", "POST"));

    [Theory]
    [InlineData("session=right")]
    [InlineData("session=wrong")]
    [InlineData("SESSION=right")]
    [InlineData("other=1; session=right")]
    [InlineData("other=1;session=right")]
    // ASP.NET Core also ends a cookie at a comma.
    [InlineData("other=1,session=right")]
    [InlineData("  session = right")]
    // Cookies that ASP.NET Core drops, or keeps one of.
    [InlineData("session")]
    [InlineData("session=")]
    [InlineData("session=a b\"c")]
    [InlineData("session=right; session=right")]
    [InlineData("@;session=right")]
    public async Task RefusesAnotherSiteTheCookie(string cookie) =>
        Assert.Equal(403, await Ask("/items/open-cookie", "cross-site", "Cookie", cookie));

    [Fact]
    public async Task AcceptsItsOwnSiteTheCookie() =>
        Assert.Equal(
            501, await Ask("/items/open-cookie", "same-origin", "Cookie", "session=right", "POST"));

    [Fact]
    public async Task AcceptsAnotherSiteAKeyThatNoBrowserSendsByItself() =>
        Assert.Equal(501, await Ask("/items/by-header", "cross-site", "x-api-key", "right"));
}
