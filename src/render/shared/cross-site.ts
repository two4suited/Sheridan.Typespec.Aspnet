// How requests that another site makes a browser send are refused, in either style (ADR 0140).
import type { ApiModel, OperationModel } from "../../model/types.js";
import { isForm } from "./body-formats.js";
import { csharpFile } from "./writer.js";

// The types a browser sends a form as, besides plain text.
const isFormType = (type: string) =>
  isForm(type) || type.split(";")[0].trim().toLowerCase() === "multipart/form-data";

/**
 * The operations that refuse cross-site requests, each with the cookies a request must hold one of
 * to be judged. An operation that takes a form judges every request, and lists none. Another that
 * a caller may sign in to with an API key in a cookie, which a browser sends by itself, judges the
 * requests that hold it.
 */
export function crossSiteProtected(model: ApiModel): Map<OperationModel, string[]> {
  return new Map(
    model.services.flatMap(({ authSchemes, groups }) => {
      const cookies = new Map(
        authSchemes
          .filter((scheme) => scheme.type === "apiKey" && scheme.in === "cookie")
          .map(({ id, name }) => [id, name ?? ""]),
      );
      return groups
        .flatMap((group) => group.operations)
        .flatMap((operation): [OperationModel, string[]][] => {
          if (operation.body?.contentTypes.some(isFormType)) return [[operation, []]];
          const held = operation.auth.flatMap(({ requirements }) =>
            requirements.flatMap(({ scheme }) => cookies.get(scheme) ?? []),
          );
          return held.length ? [[operation, [...new Set(held)]]] : [];
        });
    }),
  );
}

/** Wraps the handler of a Minimal API endpoint. */
const endpointConvention = `
    /// <summary>Refuses cross-site requests to an endpoint, before its body is read.</summary>
    public static void Protect(IEndpointConventionBuilder endpoint, params string[] cookies)
    {
        // Wraps the handler itself, so that it does not matter where middleware sits.
        endpoint.Finally(built =>
        {
            var next = built.RequestDelegate!;
            built.RequestDelegate = context =>
            {
                Require(context, cookies);
                return next(context);
            };
        });
    }
`;

/** A filter of a controller's action. */
const actionFilter = `
/// <summary>Refuses cross-site requests to an action, before its body is read.</summary>
[AttributeUsage(AttributeTargets.Method)]
internal sealed class RefuseCrossSiteAttribute(params string[] cookies)
    : Attribute, IAuthorizationFilter
{
    // An authorization filter runs before any that reads the request.
    public void OnAuthorization(AuthorizationFilterContext context) =>
        CrossSiteRequests.Require(context.HttpContext, cookies);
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
using global::Microsoft.Extensions.Configuration;
using global::Microsoft.Extensions.DependencyInjection;
using global::Microsoft.Extensions.DependencyInjection.Extensions;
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

    private IList<string> allowedOrigins = new List<string>();

    /// <summary>
    /// Other origins whose pages may call, such as <c>https://app.example.com</c>, without a path.
    /// There are no wildcards, and <c>null</c> is not an origin. The app does not start with an
    /// entry that is none.
    /// </summary>
    public IList<string> AllowedOrigins
    {
        get => allowedOrigins;
        set => allowedOrigins = value ?? new List<string>();
    }
}

internal static class CrossSiteRequests
{
    private const string Section = "CrossSiteRequests";

    public static void AddOptions(IServiceCollection services)
    {
        services.AddOptions<CrossSiteRequestOptions>().BindConfiguration(Section);
        services.TryAddEnumerable(ServiceDescriptor.Singleton<
            global::Microsoft.AspNetCore.Hosting.IStartupFilter, CrossSiteStartupCheck>());
    }

    /// <summary>Stops a host that lists what could never be matched.</summary>
    public static void RequireOrigins(IServiceProvider provider)
    {
        var options = provider.GetRequiredService<IOptionsMonitor<CrossSiteRequestOptions>>()
            .CurrentValue;
        var wrong = options.AllowedOrigins
            .Where(entry => AsSent(entry) is null)
            .Select(entry => entry is null ? "an empty entry" : $"\\"{entry}\\"")
            .ToList();
        // One text in place of a list is not bound, and would be passed over.
        var text = provider.GetService<IConfiguration>()?[$"{Section}:AllowedOrigins"];
        if (!string.IsNullOrEmpty(text))
        {
            wrong.Add($"\\"{text}\\" in place of a list");
        }

        if (wrong.Count > 0)
        {
            throw new InvalidOperationException(
                $"{Section}:AllowedOrigins takes a list of origins, such as "
                + "\\"https://app.example.com\\", without a path or wildcard. It holds: "
                + string.Join(", ", wrong));
        }
    }
${controllers ? "" : endpointConvention}
    /// <summary>Refuses a request that a page of another origin made a browser send.</summary>
    /// <param name="context">The request's context.</param>
    /// <param name="cookies">
    /// When any are named, only a request holding one of these cookies is judged.
    /// </param>
    /// <exception cref="BadHttpRequestException">The request is refused, with status 403.</exception>
    public static void Require(HttpContext context, params string[] cookies)
    {
        var options = context.RequestServices
            .GetRequiredService<IOptionsMonitor<CrossSiteRequestOptions>>().CurrentValue;
        if (!options.Enabled
            || (cookies.Length > 0 && !Holds(context.Request, cookies))
            || Accepts(context.Request, options.AllowedOrigins))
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

    // Asked as the key's handler reads a cookie, and of the header too, so that a cookie ASP.NET
    // Core drops, or one sent twice, counts as well.
    private static bool Holds(HttpRequest request, string[] cookies) =>
        cookies.Any(request.Cookies.ContainsKey)
        || request.Headers.Cookie
            .SelectMany(header => (header ?? "").Split(';', ','))
            .Any(pair => cookies.Contains(
                pair.Split('=')[0].Trim(), StringComparer.OrdinalIgnoreCase));

    // A listed origin as a browser writes it, or null when it names no one origin.
    private static string? AsSent(string? entry)
    {
        var text = entry?.EndsWith('/') == true ? entry[..^1] : entry;
        var start = text?.IndexOf("://", StringComparison.Ordinal) ?? -1;
        if (start < 1
            || text!.AsSpan(start + 3).IndexOfAny("/\\\\?#@* ") >= 0
            || !Uri.TryCreate(text, UriKind.Absolute, out var origin)
            || origin.Host.Length == 0)
        {
            return null;
        }

        // A name beyond ASCII is sent encoded, an IPv6 address in brackets, and no default port.
        var host = origin.HostNameType == UriHostNameType.IPv6 ? origin.Host : origin.IdnHost;
        var port = origin.IsDefaultPort ? "" : $":{origin.Port}";
        return $"{origin.Scheme}://{host}{port}";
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

        // Many pages, such as any sandboxed frame, send "null", which no entry stands for.
        if (origin.Count == 1
            && allowed.Any(other => string.Equals(
                AsSent(other), origin[0], StringComparison.OrdinalIgnoreCase)))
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
}

/// <summary>Checks the listed origins as the app starts.</summary>
internal sealed class CrossSiteStartupCheck : global::Microsoft.AspNetCore.Hosting.IStartupFilter
{
    public Action<global::Microsoft.AspNetCore.Builder.IApplicationBuilder> Configure(
        Action<global::Microsoft.AspNetCore.Builder.IApplicationBuilder> next) =>
        app =>
        {
            next(app);
            CrossSiteRequests.RequireOrigins(app.ApplicationServices);
        };
}${controllers ? actionFilter : ""}`,
  );
}
