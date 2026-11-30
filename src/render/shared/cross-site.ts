// How requests that another site makes a browser send are refused, in either style (ADR 0140).
import type { ApiModel, OperationModel } from "../../model/types.js";
import { isForm } from "./body-formats.js";
import { csharpFile } from "./writer.js";

// The types a browser sends a form as, besides plain text.
const isFormType = (type: string) =>
  isForm(type) || type.split(";")[0].trim().toLowerCase() === "multipart/form-data";

/**
 * The operations that refuse cross-site requests: those that take a form, and those a caller may
 * sign in to with an API key in a cookie, which a browser sends by itself.
 */
export function crossSiteProtected(model: ApiModel): Set<OperationModel> {
  return new Set(
    model.services.flatMap(({ authSchemes, groups }) => {
      const cookies = new Set(
        authSchemes
          .filter((scheme) => scheme.type === "apiKey" && scheme.in === "cookie")
          .map(({ id }) => id),
      );
      return groups
        .flatMap((group) => group.operations)
        .filter(
          ({ body, auth }) =>
            body?.contentTypes.some(isFormType) ||
            auth.some(({ requirements }) => requirements.some(({ scheme }) => cookies.has(scheme))),
        );
    }),
  );
}

/** Wraps the handler of a Minimal API endpoint. */
const endpointConvention = `
    /// <summary>Refuses cross-site requests to an endpoint, before its body is read.</summary>
    public static void Protect(IEndpointConventionBuilder endpoint)
    {
        // Wraps the handler itself, so that it does not matter where middleware sits.
        endpoint.Finally(built =>
        {
            var next = built.RequestDelegate!;
            built.RequestDelegate = context =>
            {
                Require(context);
                return next(context);
            };
        });
    }
`;

/** A filter of a controller's action. */
const actionFilter = `
/// <summary>Refuses cross-site requests to an action, before its body is read.</summary>
[AttributeUsage(AttributeTargets.Method)]
internal sealed class RefuseCrossSiteAttribute : Attribute, IAuthorizationFilter
{
    // An authorization filter runs before any that reads the request.
    public void OnAuthorization(AuthorizationFilterContext context) =>
        CrossSiteRequests.Require(context.HttpContext);
}`;

/** The generated file, for a spec with an operation to protect. */
export function renderCrossSite(rootNamespace: string, controllers = false): string {
  return csharpFile(
    `${rootNamespace}.Requests`,
    `// Inside the namespace, so that a type in the spec cannot hide these.
using global::System;
using global::System.Collections.Generic;
using global::System.Linq;
${controllers ? "using global::Microsoft.AspNetCore.Mvc.Filters;" : "using global::Microsoft.AspNetCore.Builder;"}
using global::Microsoft.AspNetCore.Http;
using global::Microsoft.Extensions.DependencyInjection;
using global::Microsoft.Extensions.Logging;
using global::Microsoft.Extensions.Options;

/// <summary>
/// Which cross-site requests the operations that take a form, or an API key in a cookie, accept.
/// Read from the section <c>CrossSiteRequests</c> of configuration, and changed in code.
/// </summary>
public sealed class CrossSiteRequestOptions
{
    /// <summary>False to accept requests from any site.</summary>
    public bool Enabled { get; set; } = true;

    /// <summary>
    /// Other origins whose pages may call, written as a browser sends them, such as
    /// <c>https://app.example.com</c>. There are no wildcards.
    /// </summary>
    public IList<string> AllowedOrigins { get; set; } = new List<string>();
}

internal static class CrossSiteRequests
{
    public static void AddOptions(IServiceCollection services) =>
        services.AddOptions<CrossSiteRequestOptions>().BindConfiguration("CrossSiteRequests");
${controllers ? "" : endpointConvention}
    /// <summary>Refuses a request that a page of another origin made a browser send.</summary>
    /// <exception cref="BadHttpRequestException">The request is refused, with status 403.</exception>
    public static void Require(HttpContext context)
    {
        var options = context.RequestServices
            .GetRequiredService<IOptionsMonitor<CrossSiteRequestOptions>>().CurrentValue;
        if (!options.Enabled || Accepts(context.Request, options.AllowedOrigins))
        {
            return;
        }

        var logger = context.RequestServices.GetRequiredService<ILoggerFactory>()
            .CreateLogger("${rootNamespace}");
        logger.LogInformation(
            "A cross-site request is refused. Origin: {Origin}. Sec-Fetch-Site: {Site}. Host: {Host}.",
            context.Request.Headers.Origin.ToString(),
            context.Request.Headers["Sec-Fetch-Site"].ToString(),
            context.Request.Host.Value);
        throw new BadHttpRequestException(
            "A cross-site request is refused.", StatusCodes.Status403Forbidden);
    }

    private static bool Accepts(HttpRequest request, IList<string> allowed)
    {
        var origin = request.Headers.Origin;
        var site = request.Headers["Sec-Fetch-Site"];
        // A browser says where a request comes from. Other clients send neither header.
        if (origin.Count == 0 && site.Count == 0)
        {
            return true;
        }

        // Many pages, such as any sandboxed frame, send "null", so it is never listed.
        if (origin.Count == 1
            && origin[0] != "null"
            && allowed.Any(other => string.Equals(
                other.TrimEnd('/'), origin[0], StringComparison.OrdinalIgnoreCase)))
        {
            return true;
        }

        // The browser's own judgment, which a proxy does not change. "none" is the user's own
        // doing, such as an address typed in. Another origin of the same site is refused too.
        if (site.Count > 0)
        {
            return site == "same-origin" || site == "none";
        }

        // Older browsers, and any over plain HTTP, send only the origin.
        return origin.Count == 1 && IsOwn(request, origin[0]);
    }

    private static bool IsOwn(HttpRequest request, string? origin) =>
        Uri.TryCreate(origin, UriKind.Absolute, out var from)
        // A proxy may end HTTPS, so an HTTPS origin may arrive over HTTP, but not the reverse.
        && (from.Scheme == Uri.UriSchemeHttps
            || (from.Scheme == Uri.UriSchemeHttp && !request.IsHttps))
        // Read with the origin's scheme, so that a port left out means the same in both.
        && Uri.TryCreate($"{from.Scheme}://{request.Host.Value}", UriKind.Absolute, out var own)
        && string.Equals(from.IdnHost, own.IdnHost, StringComparison.OrdinalIgnoreCase)
        && from.Port == own.Port;
}${controllers ? actionFilter : ""}`,
  );
}
