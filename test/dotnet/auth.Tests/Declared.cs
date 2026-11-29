using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;

namespace Auth.Tests;

/// <summary>What a host of this sample declares: the policies the spec names.</summary>
public static class Declared
{
    public static void Policies(IServiceCollection services) =>
        services.AddAuthorizationBuilder()
            .AddPolicy("Adults", policy => policy.RequireClaim("age", "adult"))
            .AddPolicy("Staff", policy => policy.RequireClaim("staff"));
}
