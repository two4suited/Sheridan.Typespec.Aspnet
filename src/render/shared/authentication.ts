// JWT bearer authentication for the schemes of `@useAuth`, configured by the host (ADR 0098).
import type { ApiModel, AuthSchemeModel } from "../../model/types.js";
import { csharpFile, stringLiteral } from "./writer.js";

const isBearer = (scheme: AuthSchemeModel) =>
  scheme.type === "oauth2" ||
  scheme.type === "openIdConnect" ||
  (scheme.type === "http" && scheme.scheme?.toLowerCase() === "bearer");

/** The names of the schemes a bearer token signs a caller in with, each once. */
export function bearerSchemes(model: ApiModel): string[] {
  const schemes = model.services.flatMap((service) => service.authSchemes).filter(isBearer);
  return [...new Set(schemes.map((scheme) => scheme.id))];
}

/** Renders the registration of the schemes, and the check that the host configured them. */
export function renderAuthentication(rootNamespace: string, schemes: string[]): string {
  return csharpFile(
    `${rootNamespace}.Authentication`,
    `// Inside the namespace, so that a type in the spec cannot hide these.
using global::System;
using global::System.Collections.Generic;
using global::System.Linq;
using global::Microsoft.AspNetCore.Authentication.JwtBearer;
using global::Microsoft.Extensions.DependencyInjection;
using global::Microsoft.Extensions.Options;

internal static class AuthenticationSetup
{
    private static readonly string[] Schemes = [${schemes.map(stringLiteral).join(", ")}];

    /// <summary>
    /// Adds a JWT bearer handler for each scheme of the spec. ASP.NET Core configures each from
    /// the section "Authentication:Schemes:" followed by its name.
    /// </summary>
    public static IServiceCollection AddGeneratedAuthentication(IServiceCollection services)
    {
        var builder = services.AddAuthentication();
        foreach (var scheme in Schemes)
        {
            builder.AddJwtBearer(scheme, _ => { });
        }

        return services;
    }

    /// <summary>Stops a host that has not said whose tokens to accept.</summary>
    public static void RequireConfiguration(IServiceProvider provider)
    {
        var configured = provider.GetRequiredService<IOptionsMonitor<JwtBearerOptions>>();
        var missing = Schemes.Where(scheme => !CanAcceptTokens(configured.Get(scheme))).ToList();
        if (missing.Count > 0)
        {
            throw new InvalidOperationException(
                "Say whose tokens to accept, in configuration or in code, for:\\n"
                + string.Join("\\n", missing.Select(scheme =>
                    $"Authentication:Schemes:{scheme} (set ValidAudiences, with Authority or with ValidIssuer and SigningKeys)")));
        }
    }

    // Without keys, an issuer and an audience, a handler would refuse every token.
    private static bool CanAcceptTokens(JwtBearerOptions options)
    {
        var parameters = options.TokenValidationParameters;
        // An authority publishes its keys and its issuer.
        var published = options.ConfigurationManager is not null || options.Configuration is not null;
        var keys = published
            || parameters.IssuerSigningKey is not null
            || parameters.IssuerSigningKeys?.Any() == true
            || parameters.IssuerSigningKeyResolver is not null;
        var issuer = published
            || !parameters.ValidateIssuer
            || !string.IsNullOrEmpty(parameters.ValidIssuer)
            || parameters.ValidIssuers?.Any() == true
            || parameters.IssuerValidator is not null;
        var audience = !parameters.ValidateAudience
            || !string.IsNullOrEmpty(parameters.ValidAudience)
            || parameters.ValidAudiences?.Any() == true
            || parameters.AudienceValidator is not null;
        return keys && issuer && audience;
    }
}`,
  );
}
