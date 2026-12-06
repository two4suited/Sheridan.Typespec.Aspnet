// Authentication for the schemes of `@useAuth`: JWT bearer handlers, which the host configures
// (ADR 0098), and handlers for API keys, Basic and other HTTP schemes, which ask a validator of the
// host (ADR 0099, ADR 0152).
import type { Type } from "@typespec/compiler";
import type { ApiModel, AuthSchemeModel, OperationModel } from "../../model/types.js";
import { pascalCase } from "../../naming/identifiers.js";
import type { ProjectFile } from "../../scaffold/projects.js";
import type { Registration } from "./stubs.js";
import { csharpFile, stringLiteral } from "./writer.js";

const isBearer = (scheme: AuthSchemeModel) =>
  scheme.type === "oauth2" ||
  scheme.type === "openIdConnect" ||
  (scheme.type === "http" && scheme.scheme?.toLowerCase() === "bearer");

const isBasic = (scheme: AuthSchemeModel) =>
  scheme.type === "http" && scheme.scheme?.toLowerCase() === "basic";

/** The characters of an HTTP scheme name, which is a token (RFC 9110). */
const isToken = (name: string) => /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name);

/** Any other HTTP scheme, whose credentials are handed to a validator as they are sent. */
const isCustom = (scheme: AuthSchemeModel) =>
  scheme.type === "http" && !isBearer(scheme) && !isBasic(scheme);

/** True for a scheme the generated code adds a handler for. */
const isGenerated = (scheme: AuthSchemeModel) =>
  isBearer(scheme) || scheme.type === "apiKey" || isBasic(scheme) || isCustom(scheme);

/** A scheme whose credentials a validator of the host judges. */
export interface ValidatedScheme {
  id: string;
  kind: "apiKey" | "basic" | "custom";
  /** The HTTP scheme a custom scheme reads, such as `SharedAccessKey`. */
  httpScheme?: string;
  /** Where an API key is read from. */
  in?: string;
  /** The name of the header, query value or cookie holding an API key. */
  name?: string;
  /** The interface a host implements, and the class of its stub. */
  validator: string;
}

export interface Schemes {
  /** The names of the schemes a bearer token signs a caller in with. */
  bearer: string[];
  validated: ValidatedScheme[];
  /** The services a host can give handlers of their own (ADR 0136). */
  separable: SeparableService[];
}

/** A service that names a scheme as another service does, and so shares its handler. */
export interface SeparableService {
  /** Its namespace, which a host names it by. */
  name: string;
  /** The schemes it shares. */
  schemes: string[];
}

/** Two schemes that a server cannot hold both of, and why. */
export interface Clash {
  scheme: string;
  other: string;
  /** True when they have one name but differ, rather than names too alike. */
  differ: boolean;
  /** The model that declares the second of them. */
  source: Type;
}

/** What makes a scheme the scheme it is, to a server. */
const meaning = ({ type, scheme, in: location, name }: AuthSchemeModel) =>
  JSON.stringify([type, scheme?.toLowerCase(), location, name]);

/**
 * The schemes of a spec that are generated, each once. Schemes are never told apart by a number,
 * which would follow their order in the spec, so that a handler's settings or validator would pass
 * to another scheme when the spec is reordered.
 */
export function schemesOf(model: ApiModel): Schemes & { clashes: Clash[] } {
  const found = new Map<string, AuthSchemeModel>();
  /** The first scheme of each name, as far as case and punctuation tell names apart. */
  const names = new Map<string, string>();
  const clashes: Clash[] = [];
  const declared = model.services.flatMap(({ namespace, authSchemes }) =>
    authSchemes.filter(isGenerated).map((scheme) => ({ service: namespace.join("."), scheme })),
  );
  for (const { scheme } of declared) {
    const same = found.get(scheme.id);
    if (same) {
      // Services may share a scheme, but not give one name two meanings.
      const alike = isBearer(same) ? isBearer(scheme) : meaning(same) === meaning(scheme);
      if (!alike)
        clashes.push({ scheme: scheme.id, other: same.id, differ: true, source: scheme.source });
      continue;
    }
    const key = pascalCase(scheme.id).toLowerCase();
    const other = names.get(key);
    if (other !== undefined)
      clashes.push({ scheme: scheme.id, other, differ: false, source: scheme.source });
    names.set(key, other ?? scheme.id);
    found.set(scheme.id, scheme);
  }
  const validated = [...found.values()]
    .filter((scheme) => !isBearer(scheme))
    .map((scheme): ValidatedScheme => {
      const validator = `${pascalCase(scheme.id)}Validator`;
      if (scheme.type === "apiKey")
        return { id: scheme.id, kind: "apiKey", in: scheme.in, name: scheme.name, validator };
      return isCustom(scheme)
        ? { id: scheme.id, kind: "custom", httpScheme: scheme.scheme ?? "", validator }
        : { id: scheme.id, kind: "basic", validator };
    });
  return {
    bearer: [...found.values()].filter(isBearer).map((scheme) => scheme.id),
    validated,
    separable: separableServices(declared),
    clashes,
  };
}

/** The services naming a scheme that another names too. The versions of a service are one. */
function separableServices(
  declared: { service: string; scheme: AuthSchemeModel }[],
): SeparableService[] {
  const services = new Map<string, Set<string>>();
  const users = new Map<string, Set<string>>();
  for (const { service, scheme } of declared) {
    services.set(service, (services.get(service) ?? new Set()).add(scheme.id));
    users.set(scheme.id, (users.get(scheme.id) ?? new Set()).add(service));
  }
  return [...services].flatMap(([name, ids]) => {
    const schemes = [...ids].filter((id) => users.get(id)!.size > 1);
    return schemes.length > 0 ? [{ name, schemes }] : [];
  });
}

/**
 * The value of a request a scheme reads, of which a request has one, compared without case as
 * ASP.NET Core compares names.
 */
const reads = (scheme: AuthSchemeModel): string | undefined => {
  if (scheme.type === "apiKey") return `${scheme.in}:${scheme.name?.toLowerCase()}`;
  return isBearer(scheme) || isBasic(scheme) || isCustom(scheme)
    ? "header:authorization"
    : undefined;
};

/** An operation asking for a way to sign in that no generated server can offer. */
export interface Unsupported {
  operation: OperationModel;
  /** Set when the scheme has a name that cannot be one, rather than a clash of what it reads. */
  scheme?: string;
}

/**
 * The operations whose ways to sign in cannot be generated. Leaving a scheme out would ask less of
 * a caller than the spec does, so each is refused (issue 40).
 */
export function unsupportedAuthentication(model: ApiModel): Unsupported[] {
  return model.services.flatMap((service) => {
    const schemes = new Map(service.authSchemes.map((scheme) => [scheme.id, scheme]));
    const operations = service.groups.flatMap((group) => group.operations);
    return operations.flatMap((operation): Unsupported[] => {
      // Anyone may call it, however else the spec lets them sign in.
      if (operation.anonymous) return [];
      for (const option of operation.auth) {
        const required = option.requirements.map(({ scheme }) => schemes.get(scheme)!);
        const named = required.find((scheme) => isCustom(scheme) && !isToken(scheme.scheme ?? ""));
        if (named) return [{ operation, scheme: named.scheme ?? "" }];
        // A scheme written twice is one scheme.
        const read = [...new Set(required)].flatMap((scheme) => reads(scheme) ?? []);
        if (new Set(read).size < read.length) return [{ operation }];
      }
      return [];
    });
  });
}

/** What a host registers to judge credentials: its stubs or, without them, its own classes. */
export function validatorRegistrations(
  schemes: Schemes,
  rootNamespace: string,
  host: string,
  scaffolded = true,
): Registration[] {
  return schemes.validated.map(({ validator }) => ({
    contract: `global::${rootNamespace}.Authentication.I${validator}`,
    implementation: scaffolded ? `global::${host}.Authentication.${validator}` : `Your${validator}`,
  }));
}

const xmlEscape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const claims = "global::System.Security.Claims.ClaimsPrincipal";
const task = "global::System.Threading.Tasks.Task";
const cancellation = "global::System.Threading.CancellationToken cancellationToken";

const parameters = (scheme: ValidatedScheme) =>
  scheme.kind === "apiKey"
    ? ["string apiKey", cancellation]
    : scheme.kind === "custom"
      ? ["string credentials", cancellation]
      : ["string userName", "string password", cancellation];

/** The interfaces a host implements to judge credentials. */
export function renderValidators(rootNamespace: string, schemes: ValidatedScheme[]): string {
  const body = schemes.map((scheme) => {
    const what =
      scheme.kind === "apiKey"
        ? "an API key"
        : scheme.kind === "custom"
          ? `the credentials of the HTTP scheme ${xmlEscape(scheme.httpScheme ?? "")}, as they follow its name in the Authorization header`
          : "a user name and password";
    return [
      `/// <summary>Judges ${what} for the scheme <c>${pascalCase(scheme.id)}</c>.</summary>`,
      `public interface I${scheme.validator}`,
      "{",
      "    /// <summary>",
      "    /// Who the credentials belong to, or null to refuse them. Give the identity an",
      "    /// authentication type, or the caller is refused.",
      "    /// </summary>",
      `    ${task}<${claims}?> ValidateAsync(`,
      `        ${parameters(scheme).join(",\n        ")});`,
      "}",
    ].join("\n");
  });
  return csharpFile(`${rootNamespace}.Authentication`, body.join("\n\n"));
}

/** A class of the host for each validator, which refuses every credential until written. */
export function renderValidatorStubs(
  schemes: ValidatedScheme[],
  rootNamespace: string,
  host: string,
): ProjectFile[] {
  return schemes.map((scheme) => ({
    path: `${host}/Authentication/${scheme.validator}.cs`,
    content: `// Created once by Sheridan.Typespec.Aspnet. This file is yours to change.

namespace ${host}.Authentication;

public class ${scheme.validator} : global::${rootNamespace}.Authentication.I${scheme.validator}
{
    // Refuses every credential. Return who they belong to once you have checked them.
    public ${task}<${claims}?> ValidateAsync(
        ${parameters(scheme).join(",\n        ")}) =>
        ${task}.FromResult<${claims}?>(null);
}
`,
  }));
}

/** Adds, under a name, the handler of a scheme whose credentials the validator found judges. */
function addHandler(scheme: ValidatedScheme, name: string, validator: string, indent: string) {
  const options =
    scheme.kind === "apiKey"
      ? [
          `    options.In = ${stringLiteral(scheme.in ?? "header")};`,
          `    options.KeyName = ${stringLiteral(scheme.name ?? "")};`,
        ]
      : scheme.kind === "custom"
        ? [`    options.HttpScheme = ${stringLiteral(scheme.httpScheme ?? "")};`]
        : [];
  const given =
    scheme.kind === "apiKey"
      ? "key"
      : scheme.kind === "custom"
        ? "credentials"
        : "userName, password";
  const lambda =
    scheme.kind === "apiKey"
      ? "(provider, key, stop)"
      : scheme.kind === "custom"
        ? "(provider, credentials, stop)"
        : "(provider, userName, password, stop)";
  const type = scheme.kind === "apiKey" ? "ApiKey" : scheme.kind === "custom" ? "Http" : "Basic";
  return [
    `builder.AddScheme<${type}Options, ${type}Handler>(${stringLiteral(name)}, options =>`,
    "{",
    ...options,
    `    options.Judge = ${lambda} =>`,
    `        provider.${validator}.ValidateAsync(${given}, stop);`,
    "});",
  ]
    .map((line) => `${indent}${line}`)
    .join("\n");
}

/** Renders the registration of the schemes, and the check that the host configured them. */
export function renderAuthentication(rootNamespace: string, schemes: Schemes): string {
  const { bearer, validated, separable } = schemes;
  const registrations = validated.map((scheme) =>
    addHandler(scheme, scheme.id, `GetRequiredService<I${scheme.validator}>()`, "        "),
  );
  const jwt = bearer.length
    ? `
    private static readonly string[] Schemes = [${bearer.map(stringLiteral).join(", ")}];
`
    : "";
  const addJwt = bearer.length
    ? [
        "        foreach (var scheme in Schemes)",
        "        {",
        "            builder.AddJwtBearer(scheme, _ => { });",
        "        }",
      ]
    : [];
  const check = requireConfiguration(
    bearer.length > 0,
    separable.length > 0,
    separatesValidators(schemes),
  );
  const handlers = [
    ...(validated.some((s) => s.kind === "apiKey") ? [apiKeyHandler] : []),
    ...(validated.some((s) => s.kind === "basic") ? [basicHandler] : []),
    ...(validated.some((s) => s.kind === "custom") ? [httpHandler] : []),
    ...(separable.length > 0 ? [separatedService] : []),
  ];
  return csharpFile(
    `${rootNamespace}.Authentication`,
    `// Inside the namespace, so that a type in the spec cannot hide these.
using global::System;
using global::System.Collections.Generic;
using global::System.Linq;
using global::System.Security.Claims;
using global::System.Text;
using global::System.Text.Encodings.Web;
using global::System.Threading;
using global::System.Threading.Tasks;
using global::Microsoft.AspNetCore.Authentication;${bearer.length ? "\nusing global::Microsoft.AspNetCore.Authentication.JwtBearer;" : ""}
using global::Microsoft.AspNetCore.Http;
using global::Microsoft.Extensions.DependencyInjection;
using global::Microsoft.Extensions.Logging;
using global::Microsoft.Extensions.Options;

internal static class AuthenticationSetup
{${jwt}
    /// <summary>Adds a handler for each scheme of the spec, named after it.</summary>
    public static IServiceCollection AddGeneratedAuthentication(IServiceCollection services)
    {
        var builder = services.AddAuthentication();
${[...addJwt, ...registrations].join("\n")}
        return services;
    }${separable.length > 0 ? separate(schemes) : ""}${check}
}${handlers.join("")}`,
  );
}

/** True when a service that can be separated would need validators of its own. */
export function separatesValidators({ validated, separable }: Schemes): boolean {
  return separable.some(({ schemes }) => validated.some(({ id }) => schemes.includes(id)));
}

/** Renders what gives one service handlers of its own, when the host asks (ADR 0136). */
function separate({ bearer, validated, separable }: Schemes): string {
  const indent = " ".repeat(16);
  const list = (values: string[]) => `[${values.join(", ")}]`;
  const cases = separable.map(({ name, schemes }) => {
    const own = (id: string) => `${name}.${id}`;
    const tokens = schemes.filter((id) => bearer.includes(id)).map(own);
    const judged = validated.filter(({ id }) => schemes.includes(id));
    const added = [
      ...tokens.map((token) => `${indent}builder.AddJwtBearer(${stringLiteral(token)}, _ => { });`),
      ...judged.map((scheme) => {
        const handler = own(scheme.id);
        const validator = `GetRequiredKeyedService<I${scheme.validator}>(${stringLiteral(handler)})`;
        return addHandler(scheme, handler, validator, indent);
      }),
    ];
    const validators = judged.map(
      ({ id, validator }) => `(typeof(I${validator}), ${stringLiteral(own(id))})`,
    );
    return [
      `            case ${stringLiteral(name)}:`,
      ...added,
      `${indent}services.AddSingleton(new SeparatedService(`,
      `${indent}    ${stringLiteral(name)},`,
      `${indent}    ${list(schemes.map(stringLiteral))},`,
      `${indent}    ${list(tokens.map(stringLiteral))},`,
      `${indent}    ${list(validators)}));`,
      `${indent}break;`,
    ].join("\n");
  });
  const unknown = `Name one of: ${separable.map(({ name }) => name).join(", ")}.`;
  return `

    /// <summary>Gives a service handlers of its own for the schemes it shares by name.</summary>
    public static IServiceCollection Separate(IServiceCollection services, string service)
    {
        // Asked twice, it is done once: a handler cannot be added again.
        if (services.Any(added => !added.IsKeyedService
            && added.ImplementationInstance is SeparatedService separated && separated.Name == service))
        {
            return services;
        }

        var builder = services.AddAuthentication();
        switch (service)
        {
${cases.join("\n")}
            default:
                throw new ArgumentException(
                    $"No service \\"{service}\\" shares an authentication scheme. "
                    + ${stringLiteral(unknown)},
                    nameof(service));
        }

        return services;
    }`;
}

/** Renders the check a host must pass before it starts, when there is anything to check. */
function requireConfiguration(tokens: boolean, separable: boolean, ownValidators: boolean) {
  if (!tokens && !ownValidators) return "";
  const checked = separable
    ? `Schemes
            .Concat(provider.GetServices<SeparatedService>().SelectMany(service => service.Tokens))
            .Where(scheme => !CanAcceptTokens(configured.Get(scheme))).ToList()`
    : "Schemes.Where(scheme => !CanAcceptTokens(configured.Get(scheme))).ToList()";
  const summary = tokens
    ? "Stops a host that has not said whose tokens to accept."
    : "Stops a host that has not said who judges the credentials of a separated service.";
  const validators = ownValidators ? "\n        RequireOwnValidators(provider);" : "";
  const jwt = tokens
    ? `
        var configured = provider.GetRequiredService<IOptionsMonitor<JwtBearerOptions>>();
        var missing = ${checked};
        if (missing.Count > 0)
        {
            throw new InvalidOperationException(
                "Say whose tokens to accept, in configuration or in code, for:\\n"
                + string.Join("\\n", missing.Select(scheme =>
                    $"Authentication:Schemes:{scheme} (set ValidAudiences, with Authority or with ValidIssuer and SigningKeys)")));
        }`
    : "";
  return `

    /// <summary>${summary}</summary>
    public static void RequireConfiguration(IServiceProvider provider)
    {${validators}${jwt}
    }${ownValidators ? ownValidatorsCheck : ""}${tokens ? canAcceptTokens : ""}`;
}

// A separated service never falls back to the validator the others share.
const ownValidatorsCheck = `

    private static void RequireOwnValidators(IServiceProvider provider)
    {
        // A container that cannot say what it holds is trusted.
        if (provider.GetService<IServiceProviderIsKeyedService>() is not { } registered)
        {
            return;
        }

        var missing = provider.GetServices<SeparatedService>()
            .SelectMany(service => service.Validators)
            .Where(own => !registered.IsKeyedService(own.Validator, own.Scheme))
            .Select(own =>
                $"builder.Services.AddKeyedScoped<{own.Validator.Name}, Your{own.Validator.Name[1..]}>(\\"{own.Scheme}\\");")
            .ToList();
        if (missing.Count > 0)
        {
            throw new InvalidOperationException(
                "Register a validator of its own for each scheme of a separated service:\\n"
                + string.Join("\\n", missing));
        }
    }`;

// ASP.NET Core configures each JWT bearer handler from its section of the settings.
const canAcceptTokens = `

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
    }`;

const separatedService = `

/// <summary>A service the host gave handlers of its own, and what they are.</summary>
internal sealed record SeparatedService(
    string Name, string[] Schemes, string[] Tokens, (Type Validator, string Scheme)[] Validators)
{
    /// <summary>The name of the service's own handler for a scheme.</summary>
    public string SchemeOf(string scheme) => Name + "." + scheme;
}`;

// What a handler makes of what a validator says.
const judged = `
        // A principal without an authentication type counts as nobody signed in.
        return principal?.Identity?.IsAuthenticated == true
            ? AuthenticateResult.Success(new AuthenticationTicket(principal, Scheme.Name))
            : AuthenticateResult.Fail("The credentials are refused.");`;

const apiKeyHandler = `

internal sealed class ApiKeyOptions : AuthenticationSchemeOptions
{
    /// <summary>"header", "query" or "cookie".</summary>
    public string In { get; set; } = "header";

    public string KeyName { get; set; } = "";

    public Func<IServiceProvider, string, CancellationToken, Task<ClaimsPrincipal?>> Judge { get; set; } =
        (_, _, _) => Task.FromResult<ClaimsPrincipal?>(null);
}

/// <summary>Signs in a caller by the API key a request holds.</summary>
internal sealed class ApiKeyHandler(
    IOptionsMonitor<ApiKeyOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<ApiKeyOptions>(options, logger, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        string? key;
        if (Options.In == "cookie")
        {
            // ASP.NET Core keeps one of two cookies of a name, which another site of the domain
            // could use to choose whose key is sent.
            var sent = Request.Headers.Cookie
                .SelectMany(header => (header ?? "").Split(';'))
                .Count(pair => string.Equals(
                    pair.Split('=')[0].Trim(), Options.KeyName, StringComparison.OrdinalIgnoreCase));
            if (sent > 1)
            {
                return AuthenticateResult.Fail("More than one API key is sent.");
            }

            key = Request.Cookies[Options.KeyName];
        }
        else
        {
            var values = Options.In == "query" ? Request.Query[Options.KeyName] : Request.Headers[Options.KeyName];
            if (values.Count > 1)
            {
                return AuthenticateResult.Fail("More than one API key is sent.");
            }

            key = values.Count == 1 ? values[0] : null;
        }

        if (string.IsNullOrEmpty(key))
        {
            return AuthenticateResult.NoResult();
        }

        var principal = await Options.Judge(Context.RequestServices, key, Context.RequestAborted);${judged}
    }
}`;

const basicHandler = `

internal sealed class BasicOptions : AuthenticationSchemeOptions
{
    public Func<IServiceProvider, string, string, CancellationToken, Task<ClaimsPrincipal?>> Judge { get; set; } =
        (_, _, _, _) => Task.FromResult<ClaimsPrincipal?>(null);
}

/// <summary>Signs in a caller by the user name and password of Basic authentication.</summary>
internal sealed class BasicHandler(
    IOptionsMonitor<BasicOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<BasicOptions>(options, logger, encoder)
{
    // Refuses bytes that are not text, rather than replacing them.
    private static readonly UTF8Encoding Text = new(false, true);

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var values = Request.Headers.Authorization;
        if (values.Count > 1
            && values.Any(value => value?.StartsWith("Basic ", StringComparison.OrdinalIgnoreCase) == true))
        {
            return AuthenticateResult.Fail("More than one Authorization header is sent.");
        }

        if (values.Count != 1
            || values[0] is not { } header
            || !header.StartsWith("Basic ", StringComparison.OrdinalIgnoreCase))
        {
            return AuthenticateResult.NoResult();
        }

        string credentials;
        try
        {
            credentials = Text.GetString(Convert.FromBase64String(header[6..].Trim()));
        }
        catch (Exception exception) when (exception is FormatException or ArgumentException)
        {
            return AuthenticateResult.Fail("The credentials cannot be read.");
        }

        // A user name holds no colon; a password may.
        var colon = credentials.IndexOf(':');
        if (colon < 0)
        {
            return AuthenticateResult.Fail("The credentials cannot be read.");
        }

        var principal = await Options.Judge(
            Context.RequestServices,
            credentials[..colon],
            credentials[(colon + 1)..],
            Context.RequestAborted);${judged}
    }

    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = StatusCodes.Status401Unauthorized;
        var realm = Scheme.Name.Replace("\\\\", "\\\\\\\\").Replace("\\"", "\\\\\\"");
        Response.Headers.Append("WWW-Authenticate", $"Basic realm=\\"{realm}\\", charset=\\"UTF-8\\"");
        return Task.CompletedTask;
    }
}`;

const httpHandler = `

internal sealed class HttpOptions : AuthenticationSchemeOptions
{
    /// <summary>The name of the HTTP scheme, which starts the Authorization header.</summary>
    public string HttpScheme { get; set; } = "";

    public Func<IServiceProvider, string, CancellationToken, Task<ClaimsPrincipal?>> Judge { get; set; } =
        (_, _, _) => Task.FromResult<ClaimsPrincipal?>(null);
}

/// <summary>Signs in a caller by the credentials of an HTTP scheme the spec names.</summary>
internal sealed class HttpHandler(
    IOptionsMonitor<HttpOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<HttpOptions>(options, logger, encoder)
{
    // A value names the scheme when it starts with it and a space, or is the scheme alone.
    private bool Names(string? value) =>
        value is not null
        && (value.StartsWith(Options.HttpScheme + " ", StringComparison.OrdinalIgnoreCase)
            || value.Trim().Equals(Options.HttpScheme, StringComparison.OrdinalIgnoreCase));

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var values = Request.Headers.Authorization;
        if (values.Count > 1 && values.Any(Names))
        {
            return AuthenticateResult.Fail("More than one Authorization header is sent.");
        }

        if (values.Count != 1 || values[0] is not { } header || !Names(header))
        {
            return AuthenticateResult.NoResult();
        }

        var credentials = header.Trim().Length > Options.HttpScheme.Length
            ? header.Trim()[Options.HttpScheme.Length..].Trim()
            : "";
        if (credentials.Length == 0)
        {
            return AuthenticateResult.Fail("The credentials are empty.");
        }

        var principal = await Options.Judge(Context.RequestServices, credentials, Context.RequestAborted);${judged}
    }

    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = StatusCodes.Status401Unauthorized;
        Response.Headers.Append("WWW-Authenticate", Options.HttpScheme);
        return Task.CompletedTask;
    }
}`;
