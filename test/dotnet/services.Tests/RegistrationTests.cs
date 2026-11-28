using System;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Xunit;

namespace Services.Tests;

public class RegistrationTests
{
    [Fact]
    public void FailsAtStartupNamingEveryMissingService()
    {
        var builder = WebApplication.CreateBuilder();
        builder.Services.AddServicesApi();
        using var app = builder.Build();

        var error = Assert.Throws<InvalidOperationException>(() => app.MapServicesApi());

        Assert.Contains("AddScoped<global::Services.IWidgetsService, ", error.Message);
        Assert.Contains("global::Services.IPartsService", error.Message);
    }

#if STUBS
    [Fact]
    public void StartsWithTheStubsValidatingScopes()
    {
        var builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { EnvironmentName = Environments.Development });
        builder.Services.AddServicesApi();
        foreach (var type in typeof(RegistrationTests).Assembly.GetTypes())
        {
            if (type.Namespace?.StartsWith("Services.Api.Services") == true && type.IsClass)
            {
                builder.Services.AddScoped(type.GetInterfaces()[0], type);
            }
        }

        using var app = builder.Build();

        app.MapServicesApi();
    }
#endif
}
