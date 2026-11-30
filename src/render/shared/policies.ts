// An authorization policy for each operation that needs a signed-in caller (ADR 0101).
import type { ApiModel, OperationModel, RequirementModel } from "../../model/types.js";
import type { SeparableService } from "./authentication.js";
import { csharpFile, stringLiteral } from "./writer.js";

export interface OperationPolicy {
  /** The name the policy is registered under. */
  name: string;
  operation: OperationModel;
  /** The namespace of the service the operation is of. */
  service: string;
}

/** Starts the name of every generated policy, which no policy of the host may be called. */
export const reserved = "Spec.";

/** True for a name that only a generated policy may have. Names ignore case. */
export const isReserved = (name: string) => name.toLowerCase().startsWith(reserved.toLowerCase());

/**
 * One policy for each operation that is not anonymous, named after it: its namespaces, group and
 * name, leaving out a part that repeats the one before, and numbered if that is taken.
 */
export function policiesOf(model: ApiModel): OperationPolicy[] {
  const taken = new Set<string>();
  return model.services.flatMap((service) =>
    service.groups.flatMap((group) =>
      group.operations.flatMap((operation) => {
        if (operation.anonymous) return [];
        const version = group.version?.name ?? "";
        const wanted = ["Spec", version, ...group.namespace, group.name, operation.name]
          .filter((part, index, parts) => part && part !== parts[index - 1])
          .join(".");
        let name = wanted;
        for (let number = 2; taken.has(name.toLowerCase()); number++) name = `${wanted}${number}`;
        taken.add(name.toLowerCase());
        return [{ name, operation, service: service.namespace.join(".") }];
      }),
    ),
  );
}

/**
 * The policy an operation's route is put under, or nothing for one anyone may call. Fails rather
 * than leave open an operation that has no policy.
 */
export function accessOf(
  policies: OperationPolicy[],
): (operation: OperationModel) => string | undefined {
  const names = new Map(policies.map(({ operation, name }) => [operation, name]));
  return (operation) => {
    if (operation.anonymous) return undefined;
    const name = names.get(operation);
    if (name === undefined) throw new Error(`The operation "${operation.name}" has no policy.`);
    return name;
  };
}

/** The policies a host declares itself, which the spec names. */
export function namedPolicies(policies: OperationPolicy[]): string[] {
  const names = policies.flatMap(({ operation }) =>
    operation.requirements.filter((r) => r.kind === "policy").flatMap((r) => r.values),
  );
  return [...new Set(names)];
}

const strings = (values: string[]) =>
  values.length ? `[${values.map(stringLiteral).join(", ")}]` : "[]";

function need(requirement: RequirementModel): string {
  const { kind, claim, values } = requirement;
  const type = kind === "claim" ? `${stringLiteral(claim!)}, ` : "";
  return `new ${kind[0].toUpperCase()}${kind.slice(1)}Need(${type}${strings(values)})`;
}

/** The ways to sign in to an operation, each a list of schemes with the scopes each must give. */
function ways(operation: OperationModel): string {
  const written = operation.auth.map((option) => {
    const schemes = option.requirements.map(
      ({ scheme, scopes }) => `new(${stringLiteral(scheme)}, ${strings(scopes)})`,
    );
    return `[${schemes.join(", ")}]`;
  });
  return `[${written.join(", ")}]`;
}

/**
 * Renders the policies, and what judges them. `generatedSchemes` names the authentication schemes
 * the generated code adds, and `separable` the services a host can give handlers of their own.
 */
export function renderPolicies(
  rootNamespace: string,
  policies: OperationPolicy[],
  generatedSchemes: string[] = [],
  separable: SeparableService[] = [],
): string {
  const separates = new Set(separable.map(({ name }) => name));
  const separated = `global::${rootNamespace}.Authentication.SeparatedService`;
  const added = policies.map(({ name, operation, service }) => {
    const signIn =
      separates.has(service) && operation.auth.length > 0
        ? `Own(separated, ${stringLiteral(service)}, ${ways(operation)})`
        : ways(operation);
    return `        Add(options, ${stringLiteral(name)}, ${signIn}, [${operation.requirements.map(need).join(", ")}]);`;
  });
  // A host may separate a service after adding the API, so the policies are made when first asked.
  const register = separable.length
    ? `        services.AddOptions<AuthorizationOptions>()
            .Configure<IEnumerable<${separated}>>(AddPolicies);
        return services.AddAuthorization();`
    : "        return services.AddAuthorization(AddPolicies);";
  const takes = separable.length
    ? `
        AuthorizationOptions options, IEnumerable<${separated}> separated`
    : "AuthorizationOptions options";
  const own = separable.length
    ? `
    // The ways to sign in to an operation, with the handlers of its service where it has its own.
    private static Scheme[][] Own(
        IEnumerable<${separated}> separated, string service, Scheme[][] ways)
    {
        var found = separated.FirstOrDefault(own => own.Name == service);
        return found is null
            ? ways
            : [.. ways.Select(way => way
                .Select(scheme => found.Schemes.Contains(scheme.Name)
                    ? scheme with { Name = found.SchemeOf(scheme.Name) }
                    : scheme)
                .ToArray())];
    }
`
    : "";
  const named = namedPolicies(policies);
  const generated = policies.map(({ name }) => name);
  // With no way to sign in declared, only the host's default scheme can sign a caller in.
  const undeclared = policies.filter(({ operation }) => operation.auth.length === 0);
  return csharpFile(
    `${rootNamespace}.Authorization`,
    `// Inside the namespace, so that a type in the spec cannot hide these.
using global::System;
using global::System.Collections.Generic;
using global::System.Linq;
using global::System.Security.Claims;
using global::System.Threading.Tasks;
using global::Microsoft.AspNetCore.Authentication;
using global::Microsoft.AspNetCore.Authorization;
using global::Microsoft.AspNetCore.Http;
using global::Microsoft.Extensions.DependencyInjection;
using global::Microsoft.Extensions.DependencyInjection.Extensions;${
      undeclared.length && generatedSchemes.length
        ? "\nusing global::Microsoft.Extensions.Options;"
        : ""
    }

internal static class AuthorizationSetup
{
    // The policies of yours that the spec names.
    private static readonly string[] Named = ${strings(named)};

    private static readonly string[] Generated = ${strings(generated)};${
      undeclared.length
        ? `

    // Those whose spec declares no way to sign in.
    private static readonly string[] Undeclared = ${strings(undeclared.map(({ name }) => name))};${
      generatedSchemes.length
        ? `

    // The schemes the spec declares for other operations.
    private static readonly string[] Declared = ${strings(generatedSchemes)};`
        : ""
    }`
        : ""
    }

    /// <summary>Adds the policy of each operation that needs a signed-in caller.</summary>
    public static IServiceCollection AddGeneratedAuthorization(IServiceCollection services)
    {
        services.TryAddEnumerable(ServiceDescriptor.Singleton<IAuthorizationHandler, SpecHandler>());
        // Map...Api() makes the checks below, but a host can serve the routes without calling it.
        services.TryAddEnumerable(ServiceDescriptor.Singleton<
            global::Microsoft.AspNetCore.Hosting.IStartupFilter, AuthorizationStartupCheck>());
${register}
    }

    /// <summary>
    /// Stops a host that has not declared a policy the spec names, or has declared one that could
    /// not be judged as the spec means.
    /// </summary>
    public static void RequirePolicies(IServiceProvider provider)
    {${undeclared.length ? "\n        RequireDefaultScheme(provider);\n" : ""}
        var policies = provider.GetRequiredService<IAuthorizationPolicyProvider>();
        AuthorizationPolicy? Find(string name) => policies.GetPolicyAsync(name).GetAwaiter().GetResult();

        var missing = Named.Where(name => Find(name) is null).ToList();
        if (missing.Count > 0)
        {
            throw new InvalidOperationException(
                "Declare each policy the spec names, with AddAuthorizationBuilder().AddPolicy(...):\\n"
                + string.Join("\\n", missing));
        }

        // A policy of yours is asked about the caller the operation signed in, so schemes of its
        // own would be passed over, letting in callers it means to refuse.
        var signing = Named.Where(name => Find(name)!.AuthenticationSchemes.Count > 0).ToList();
        if (signing.Count > 0)
        {
            throw new InvalidOperationException(
                "A policy the spec names cannot choose authentication schemes. Name the schemes with"
                + " @useAuth, and remove them from:\\n" + string.Join("\\n", signing));
        }

        var replaced = Generated
            .Where(name => Find(name)?.Requirements.OfType<SpecRequirement>().Any() != true)
            .ToList();
        if (replaced.Count > 0)
        {
            throw new InvalidOperationException(
                "These policy names are the generated server's. Name your own policies otherwise:\\n"
                + string.Join("\\n", replaced));
        }
    }

${
  undeclared.length
    ? `    // Without a default scheme nobody could call these operations.
    private static void RequireDefaultScheme(IServiceProvider provider)
    {
        var schemes = provider.GetRequiredService<IAuthenticationSchemeProvider>();
        var authenticate = schemes.GetDefaultAuthenticateSchemeAsync().GetAwaiter().GetResult();
        var challenge = schemes.GetDefaultChallengeSchemeAsync().GetAwaiter().GetResult();
        if (authenticate is null
            || challenge is null${
              generatedSchemes.length
                ? `
            || Unchosen(provider, authenticate, challenge)`
                : ""
            })
        {
            throw new InvalidOperationException(
                "Operations need a signed-in caller, but there is no default authentication scheme. "
                + "Register one with AddAuthentication, naming it the default when there are several, "
                + "or add @useAuth(NoAuth) to the spec where anyone may call:\\n"
                + string.Join("\\n", Undeclared));
        }
    }
${
  generatedSchemes.length
    ? `
    // Asked of each call too, as schemes can be added and removed while the app runs.
    internal static async Task<bool> TakesUnchosen(IServiceProvider provider)
    {
        var schemes = provider.GetRequiredService<IAuthenticationSchemeProvider>();
        var authenticate = await schemes.GetDefaultAuthenticateSchemeAsync();
        var challenge = await schemes.GetDefaultChallengeSchemeAsync();
        return authenticate is not null && challenge is not null
            && Unchosen(provider, authenticate, challenge);
    }

    // ASP.NET Core makes the only scheme the default. One the spec declares for other operations
    // is not accepted for these unless the host names it.
    private static bool Unchosen(
        IServiceProvider provider, AuthenticationScheme authenticate, AuthenticationScheme challenge)
    {
        var options = provider.GetRequiredService<IOptions<AuthenticationOptions>>().Value;
        bool Taken(AuthenticationScheme scheme, string? named) =>
            (named ?? options.DefaultScheme) is null
            && Declared.Contains(scheme.Name, StringComparer.Ordinal);
        return Taken(authenticate, options.DefaultAuthenticateScheme)
            || Taken(challenge, options.DefaultChallengeScheme);
    }
`
    : ""
}
`
    : ""
}    private static void AddPolicies(${takes})
    {
${added.join("\n")}
    }
${own}
    private static void Add(AuthorizationOptions options, string name, Scheme[][] ways, Need[] needs) =>
        options.AddPolicy(name, policy =>
        {
            // Every scheme of the operation is tried. With none named, the host's default is.
            foreach (var scheme in ways.SelectMany(way => way).Select(scheme => scheme.Name).Distinct())
            {
                policy.AuthenticationSchemes.Add(scheme);
            }

            policy.RequireAuthenticatedUser();
            policy.AddRequirements(new SpecRequirement(ways, needs));
        });
}

/// <summary>
/// Checks the host's policies and default scheme as the app starts, however its routes are mapped.
/// </summary>
internal sealed class AuthorizationStartupCheck : global::Microsoft.AspNetCore.Hosting.IStartupFilter
{
    public Action<global::Microsoft.AspNetCore.Builder.IApplicationBuilder> Configure(
        Action<global::Microsoft.AspNetCore.Builder.IApplicationBuilder> next) =>
        app =>
        {
            // After the host has set up its pipeline, and before any request is taken.
            next(app);
            AuthorizationSetup.RequirePolicies(app.ApplicationServices);
        };
}

/// <summary>A way of signing in, and the scopes it must give.</summary>
internal sealed record Scheme(string Name, string[] Scopes);

/// <summary>Something a caller must have.</summary>
internal abstract record Need;

internal sealed record RoleNeed(string[] Roles) : Need;

internal sealed record PolicyNeed(string[] Policies) : Need;

internal sealed record ClaimNeed(string Type, string[] Values) : Need;

internal sealed record ScopeNeed(string[] Scopes) : Need;

/// <summary>
/// What the spec asks of a caller: one of the ways to sign in, each of its schemes with its
/// scopes, and everything needed.
/// </summary>
internal sealed record SpecRequirement(Scheme[][] Ways, Need[] Needs) : IAuthorizationRequirement;

internal sealed class SpecHandler : AuthorizationHandler<SpecRequirement>
{
    // As tokens name scopes, and as ASP.NET Core renames "scp" when it maps claims.
    private static readonly string[] ScopeClaims =
        ["scope", "scp", "http://schemas.microsoft.com/identity/claims/scope"];

    protected override async Task HandleRequirementAsync(
        AuthorizationHandlerContext context, SpecRequirement requirement)
    {
        if (context.Resource is not HttpContext http)
        {
            return;
        }

        if (requirement.Ways.Length > 0 && !await SignedIn(http, requirement.Ways))
        {
            return;
        }
${
  undeclared.length && generatedSchemes.length
    ? `
        if (requirement.Ways.Length == 0
            && await AuthorizationSetup.TakesUnchosen(http.RequestServices))
        {
            return;
        }
`
    : ""
}
        foreach (var need in requirement.Needs)
        {
            if (!await Meets(http, context.User, need))
            {
                return;
            }
        }

        context.Succeed(requirement);
    }

    // True when the caller signed in with every scheme of one way, each giving its scopes.
    private static async Task<bool> SignedIn(HttpContext http, Scheme[][] ways)
    {
        foreach (var way in ways)
        {
            var all = way.Length > 0;
            foreach (var scheme in way)
            {
                var result = await http.AuthenticateAsync(scheme.Name);
                all = result.Succeeded && scheme.Scopes.All(Scopes(result.Principal).Contains);
                if (!all)
                {
                    break;
                }
            }

            if (all)
            {
                return true;
            }
        }

        return false;
    }

    private static HashSet<string> Scopes(ClaimsPrincipal user) =>
        user.Claims
            .Where(claim => ScopeClaims.Contains(claim.Type, StringComparer.Ordinal))
            .SelectMany(claim => claim.Value.Split(' ', StringSplitOptions.RemoveEmptyEntries))
            .ToHashSet(StringComparer.Ordinal);

    private static async Task<bool> Meets(HttpContext http, ClaimsPrincipal user, Need need)
    {
        switch (need)
        {
            case RoleNeed { Roles: var roles }:
                return roles.Any(user.IsInRole);
            case ClaimNeed { Type: var type, Values: var values }:
                return user.HasClaim(claim =>
                    // The type without case, as ASP.NET Core compares it.
                    string.Equals(claim.Type, type, StringComparison.OrdinalIgnoreCase)
                    && (values.Length == 0 || values.Contains(claim.Value, StringComparer.Ordinal)));
            case ScopeNeed { Scopes: var wanted }:
                var held = Scopes(user);
                return wanted.Any(held.Contains);
            case PolicyNeed { Policies: var policies }:
                // Asked for here, as the service holds the handlers, this one among them.
                var authorization = http.RequestServices.GetRequiredService<IAuthorizationService>();
                foreach (var policy in policies)
                {
                    if ((await authorization.AuthorizeAsync(user, http, policy)).Succeeded)
                    {
                        return true;
                    }
                }

                return false;
            default:
                return false;
        }
    }
}`,
  );
}
