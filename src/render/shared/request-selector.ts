// Chooses between operations that share a verb and route, in either style.
import { csharpFile } from "./writer.js";

export function renderRequestSelector(rootNamespace: string): string {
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
    public bool IsMetBy(HttpRequest request)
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
            if (endpoint.Metadata.GetMetadata<RequestCondition>() is not null)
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
                && candidates[index].Endpoint.Metadata.GetMetadata<RequestCondition>() is { } condition
                && !condition.IsMetBy(httpContext.Request))
            {
                candidates.SetValidity(index, false);
            }
        }

        return global::System.Threading.Tasks.Task.CompletedTask;
    }
}`,
  );
}
