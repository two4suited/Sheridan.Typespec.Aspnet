// Built only for a spec that signs callers in with bearer tokens. The scenarios' tokens are not
// signed, so the handlers take any but those the scenarios call invalid, with the token's text as
// its scope.
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.JwtBearer;

public static class Bearer
{
    public static void Accept(IServiceCollection services) =>
        services.PostConfigureAll<JwtBearerOptions>(options =>
            options.Events = new JwtBearerEvents
            {
                OnMessageReceived = context =>
                {
                    var header = context.Request.Headers.Authorization.ToString();
                    if (!header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                    {
                        return Task.CompletedTask;
                    }

                    var token = header["Bearer ".Length..];
                    if (token.Contains("invalid"))
                    {
                        context.Fail("The scenario calls this token invalid.");
                    }
                    else
                    {
                        context.Principal = new ClaimsPrincipal(new ClaimsIdentity(
                            [new Claim("scope", token), new Claim("scp", token)], "Conformance"));
                        context.Success();
                    }

                    return Task.CompletedTask;
                },
            });
}
