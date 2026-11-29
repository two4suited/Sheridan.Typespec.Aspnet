// Chooses between operations that share a verb and route, in either style.
import { csharpFile } from "./writer.js";

export function renderRequestSelector(rootNamespace: string, controllers = false): string {
  // Endpoints take a condition as it is; actions can only carry attributes.
  const read = controllers
    ? "RequestCondition.Of(candidates[index].Endpoint)"
    : "candidates[index].Endpoint.Metadata.GetMetadata<RequestCondition>()";
  const applies = controllers
    ? "RequestCondition.Of(endpoint)"
    : "endpoint.Metadata.GetMetadata<RequestCondition>()";
  const of = controllers
    ? `    public static RequestCondition? Of(Endpoint endpoint)
    {
        var values = endpoint.Metadata.GetOrderedMetadata<RequiresValueAttribute>();
        var types = endpoint.Metadata.GetMetadata<RequiresContentTypeAttribute>();
        if (values.Count == 0 && types is null)
        {
            return null;
        }

        var required = new RequiredValue[values.Count];
        for (var index = 0; index < required.Length; index++)
        {
            var value = values[index];
            required[index] = new RequiredValue(value.Header, value.Name, value.Value, value.IgnoreCase);
        }

        return new RequestCondition(required, types?.ContentTypes ?? global::System.Array.Empty<string>());
    }

`
    : "";
  const attributes = controllers
    ? `

/// <summary>A query value or header a request must carry to reach an action.</summary>
[global::System.AttributeUsage(global::System.AttributeTargets.Method, AllowMultiple = true)]
internal sealed class RequiresValueAttribute(bool header, string name, string value, bool ignoreCase)
    : global::System.Attribute
{
    public bool Header { get; } = header;

    public string Name { get; } = name;

    public string Value { get; } = value;

    public bool IgnoreCase { get; } = ignoreCase;
}

/// <summary>The content types that identify a request for an action.</summary>
[global::System.AttributeUsage(global::System.AttributeTargets.Method)]
internal sealed class RequiresContentTypeAttribute(params string[] contentTypes) : global::System.Attribute
{
    public string[] ContentTypes { get; } = contentTypes;
}`
    : "";
  return csharpFile(
    `${rootNamespace}.Routing`,
    `// Inside the namespace, so that a type of the spec named alike does not hide these.
using global::Microsoft.AspNetCore.Http;
using global::Microsoft.AspNetCore.Routing;
using global::Microsoft.AspNetCore.Routing.Matching;

/// <summary>A query value or header a request must carry.</summary>
internal sealed record RequiredValue(bool Header, string Name, string Value, bool IgnoreCase)
{
    public bool IsIn(HttpRequest request)
    {
        var found = Header ? request.Headers[Name] : request.Query[Name];
        var comparison = IgnoreCase
            ? global::System.StringComparison.OrdinalIgnoreCase
            : global::System.StringComparison.Ordinal;
        return found.Count == 1 && string.Equals(found[0], Value, comparison);
    }
}

/// <summary>What a request must carry to reach one of the operations sharing a route.</summary>
internal sealed record RequestCondition(RequiredValue[] Values, string[] ContentTypes)
{
${of}    public bool IsMetBy(HttpRequest request)
    {
        foreach (var value in Values)
        {
            if (!value.IsIn(request))
            {
                return false;
            }
        }

        if (ContentTypes.Length == 0)
        {
            return true;
        }

        var sent = request.ContentType?.Split(';')[0].Trim();
        foreach (var type in ContentTypes)
        {
            if (string.Equals(type, sent, global::System.StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }

        return false;
    }
}

/// <summary>Leaves only the operations whose condition a request meets.</summary>
internal sealed class RequestSelector : MatcherPolicy, IEndpointSelectorPolicy
{
    public override int Order => 0;

    public bool AppliesToEndpoints(global::System.Collections.Generic.IReadOnlyList<Endpoint> endpoints)
    {
        foreach (var endpoint in endpoints)
        {
            if (${applies} is not null)
            {
                return true;
            }
        }

        return false;
    }

    public global::System.Threading.Tasks.Task ApplyAsync(HttpContext httpContext, CandidateSet candidates)
    {
        for (var index = 0; index < candidates.Count; index++)
        {
            if (candidates.IsValidCandidate(index)
                && ${read} is { } condition
                && !condition.IsMetBy(httpContext.Request))
            {
                candidates.SetValidity(index, false);
            }
        }

        return global::System.Threading.Tasks.Task.CompletedTask;
    }
}${attributes}`,
  );
}
