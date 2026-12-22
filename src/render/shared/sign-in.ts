// How a caller is signed in with one of the ways an operation offers: for the policy of an
// operation that needs it (ADR 0101), and for one that anyone may call (ADR 0188).
import type { ApiModel, OperationModel } from "../../model/types.js";
import { schemesOf, type SeparableService } from "./authentication.js";
import { csharpFile, stringLiteral } from "./writer.js";

/** An operation anyone may call, that signs in a caller who sends credentials. */
export interface OfferedSignIn {
  /** What the generated code knows the operation by. */
  name: string;
  operation: OperationModel;
  /** The namespace of the service the operation is of. */
  service: string;
  /** Its ways to sign in, without `NoAuth`. */
  auth: OperationModel["auth"];
}

const strings = (values: string[]) =>
  values.length ? `[${values.map(stringLiteral).join(", ")}]` : "[]";

/** The ways to sign in to an operation, each a list of schemes with the scopes each must give. */
export function ways(auth: OperationModel["auth"]): string {
  const written = auth.map((option) => {
    const schemes = option.requirements.map(
      ({ scheme, scopes }) => `new(${stringLiteral(scheme)}, ${strings(scopes)})`,
    );
    return `[${schemes.join(", ")}]`;
  });
  return `[${written.join(", ")}]`;
}

/**
 * Chosen operations, each with a name of its own: its namespaces, group and name, leaving out a
 * part that repeats the one before, and numbered if that is taken.
 */
export function namedOperations(
  model: ApiModel,
  prefix: string,
  chosen: (operation: OperationModel) => boolean,
): { name: string; operation: OperationModel; service: string }[] {
  const taken = new Set<string>();
  return model.services.flatMap((service) =>
    service.groups.flatMap((group) =>
      group.operations.filter(chosen).map((operation) => {
        const version = group.version?.name ?? "";
        const wanted = [prefix, version, ...group.namespace, group.name, operation.name]
          .filter((part, index, parts) => part && part !== parts[index - 1])
          .join(".");
        let name = wanted;
        for (let number = 2; taken.has(name.toLowerCase()); number++) name = `${wanted}${number}`;
        taken.add(name.toLowerCase());
        return { name, operation, service: service.namespace.join(".") };
      }),
    ),
  );
}

/** The ways of an operation that name a scheme, which leaves out `NoAuth`. */
function offered(operation: OperationModel, generated: Set<string>): OperationModel["auth"] {
  return operation.auth.filter(
    ({ requirements }) =>
      requirements.length > 0 && requirements.every(({ scheme }) => generated.has(scheme)),
  );
}

const generatedSchemes = (model: ApiModel) => {
  const { bearer, validated } = schemesOf(model);
  return new Set([...bearer, ...validated.map(({ id }) => id)]);
};

/** The operations that offer `NoAuth` beside another way to sign in. */
export function offeredSignIns(model: ApiModel): OfferedSignIn[] {
  const generated = generatedSchemes(model);
  return namedOperations(
    model,
    "",
    (operation) => operation.anonymous && offered(operation, generated).length > 0,
  ).map((found) => ({ ...found, auth: offered(found.operation, generated) }));
}

/** Wraps the handler of a Minimal API endpoint. */
const endpointConvention = `
    /// <summary>Signs in a caller of an endpoint that anyone may call, before it is handled.</summary>
    public static void Offer(IEndpointConventionBuilder endpoint, string operation) =>
        // Wraps the handler itself, so that it does not matter where middleware sits.
        endpoint.Finally(built =>
        {
            var next = built.RequestDelegate!;
            built.RequestDelegate = async context =>
            {
                await OfferAsync(context, operation);
                await next(context);
            };
        });
`;

/** A filter of a controller's action. */
const actionFilter = `

/// <summary>Signs in a caller of an action that anyone may call, before it is handled.</summary>
[AttributeUsage(AttributeTargets.Method)]
internal sealed class OffersSignInAttribute(string operation) : Attribute, IAsyncAuthorizationFilter
{
    // An authorization filter runs before any that reads the request.
    public Task OnAuthorizationAsync(AuthorizationFilterContext context) =>
        SignIn.OfferAsync(context.HttpContext, operation);
}`;

/** The generated file, for a spec with an operation that a caller can sign in to. */
export function renderSignIn(
  rootNamespace: string,
  offers: OfferedSignIn[],
  separable: SeparableService[],
  controllers: boolean,
): string {
  const separates = new Set(separable.map(({ name }) => name));
  const separated = `global::${rootNamespace}.Authentication.SeparatedService`;
  const own = separable.length
    ? `
    /// <summary>The ways to sign in to an operation, with the handlers of its service where it has its own.</summary>
    public static Scheme[][] Own(IEnumerable<${separated}> separated, string service, Scheme[][] ways)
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
  const ownOffers = offers.some(({ service }) => separates.has(service));
  const table = offers.map(({ name, service, auth }) => {
    const found = ways(auth);
    const value = ownOffers
      ? `(${separates.has(service) ? stringLiteral(service) : "null"}, ${found})`
      : found;
    return `        [${stringLiteral(name)}] = ${value},`;
  });
  const offer = offers.length
    ? `
    // The ways to sign in to each operation that anyone may call.
    private static readonly Dictionary<string, ${ownOffers ? "(string? Service, Scheme[][] Ways)" : "Scheme[][]"}> Offered = new()
    {
${table.join("\n")}
    };
${controllers ? "" : endpointConvention}
    /// <summary>
    /// Signs in the caller of an operation that anyone may call, when the request has the
    /// credentials of one of its ways. No other request is refused: its caller is not signed in,
    /// whatever the default scheme of the host says.
    /// </summary>
    public static async Task OfferAsync(HttpContext http, string operation)
    {
${
  ownOffers
    ? `        var (service, ways) = Offered[operation];
        if (service is not null)
        {
            ways = Own(http.RequestServices.GetServices<${separated}>(), service, ways);
        }

        http.User = await FindAsync(http, ways) ?? new ClaimsPrincipal(new ClaimsIdentity());`
    : "        http.User = await FindAsync(http, Offered[operation]) ?? new ClaimsPrincipal(new ClaimsIdentity());"
}
    }
`
    : "";
  const usings = [
    "using global::System;",
    "using global::System.Collections.Generic;",
    "using global::System.Linq;",
    "using global::System.Security.Claims;",
    "using global::System.Threading.Tasks;",
    "using global::Microsoft.AspNetCore.Authentication;",
    ...(offers.length && !controllers ? ["using global::Microsoft.AspNetCore.Builder;"] : []),
    "using global::Microsoft.AspNetCore.Http;",
    ...(offers.length && controllers ? ["using global::Microsoft.AspNetCore.Mvc.Filters;"] : []),
    ...(ownOffers ? ["using global::Microsoft.Extensions.DependencyInjection;"] : []),
  ];
  return csharpFile(
    `${rootNamespace}.Authorization`,
    `// Inside the namespace, so that a type in the spec cannot hide these.
${usings.join("\n")}

/// <summary>A way of signing in, and the scopes it must give.</summary>
internal sealed record Scheme(string Name, string[] Scopes);

internal static class SignIn
{
    // As tokens name scopes, and as ASP.NET Core renames "scp" when it maps claims.
    private static readonly string[] ScopeClaims =
        ["scope", "scp", "http://schemas.microsoft.com/identity/claims/scope"];
${offer}
    /// <summary>
    /// The caller, signed in with every scheme of one way, each giving its scopes, or null when
    /// no way is met.
    /// </summary>
    public static async Task<ClaimsPrincipal?> FindAsync(HttpContext http, Scheme[][] ways)
    {
        foreach (var way in ways)
        {
            var found = new List<ClaimsPrincipal>();
            foreach (var scheme in way)
            {
                var result = await http.AuthenticateAsync(scheme.Name);
                if (!result.Succeeded || !scheme.Scopes.All(Scopes(result.Principal).Contains))
                {
                    break;
                }

                found.Add(result.Principal);
            }

            if (way.Length > 0 && found.Count == way.Length)
            {
                // As ASP.NET Core joins those of the schemes of a policy, the last one first.
                return found is [var only]
                    ? only
                    : new ClaimsPrincipal(Enumerable.Reverse(found).SelectMany(user => user.Identities));
            }
        }

        return null;
    }

    public static HashSet<string> Scopes(ClaimsPrincipal user) =>
        user.Claims
            .Where(claim => ScopeClaims.Contains(claim.Type, StringComparer.Ordinal))
            .SelectMany(claim => claim.Value.Split(' ', StringSplitOptions.RemoveEmptyEntries))
            .ToHashSet(StringComparer.Ordinal);
${own}}${offers.length && controllers ? actionFilter : ""}`,
  );
}
