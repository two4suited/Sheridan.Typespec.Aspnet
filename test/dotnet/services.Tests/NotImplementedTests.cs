using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Logging;
using Xunit;

namespace Services.Tests;

public class NotImplementedTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("text/plain")]
    public async Task AnswersWithAProblemWhenAnOperationIsNotImplemented(string? accept)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Logging.ClearProviders();
        builder.Services.AddServicesApi();
        await using var app = builder.Build();
        app.UseServicesApi();
        app.Run(_ => throw new NotImplementedException("secret"));
        await app.StartAsync();
        using var client = new HttpClient();

        if (accept is not null)
        {
            client.DefaultRequestHeaders.Add("Accept", accept);
        }

        var response = await client.GetAsync(app.Urls.First());

        Assert.Equal(HttpStatusCode.NotImplemented, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.DoesNotContain("secret", await response.Content.ReadAsStringAsync());
    }
}
