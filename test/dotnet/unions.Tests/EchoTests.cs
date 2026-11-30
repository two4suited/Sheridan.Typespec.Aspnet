using System.Net;
using System.Reflection;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Unions.Tests;

/// <summary>Stands in for the services these tests do not call.</summary>
public class Uncalled : DispatchProxy
{
    protected override object? Invoke(MethodInfo? method, object?[]? args) =>
        throw new NotImplementedException();
}

/// <summary>A body that is a union in an envelope, over HTTP.</summary>
public class EchoTests
{
    private sealed class Echoes : IEchoesService
    {
        public Task<EchoesEchoResult> EchoAsync(Wrapped body, CancellationToken cancellationToken) =>
            Task.FromResult<EchoesEchoResult>(new EchoesEchoResult.Ok(body));
    }

    [Theory]
    [InlineData("application/json", """{"kind":"text","value":"hi"}""", HttpStatusCode.OK)]
    [InlineData("application/json", """{"kind":"dog","value":{"bark":"woof"}}""", HttpStatusCode.OK)]
    [InlineData("text/plain", """{"kind":"text","value":"hi"}""", HttpStatusCode.UnsupportedMediaType)]
    public async Task ReadsAndAnswersJson(string sent, string body, HttpStatusCode expected)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddUnionsApi();
        builder.Services.AddSingleton<IEchoesService, Echoes>();
        builder.Services.AddSingleton(DispatchProxy.Create<IUnionsService, Uncalled>());
        builder.Services.AddSingleton(DispatchProxy.Create<IGaragesService, Uncalled>());
        await using var app = builder.Build();
        app.UseUnionsApi();
        app.MapUnionsApi();
        await app.StartAsync();
        using var client = new HttpClient
        {
            BaseAddress = new Uri(app.Services.GetRequiredService<IServer>()
                .Features.Get<IServerAddressesFeature>()!.Addresses.First()),
        };

        using var response = await client.PostAsync(
            "/echo", new StringContent(body, Encoding.UTF8, sent));

        Assert.Equal(expected, response.StatusCode);
        if (expected == HttpStatusCode.OK)
        {
            Assert.Equal("application/json", response.Content.Headers.ContentType!.MediaType);
            Assert.Equal(body, await response.Content.ReadAsStringAsync());
        }
    }
}
