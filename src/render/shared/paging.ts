// Links between the pages of a list, built from the request being served (ADR 0107).
import { csharpFile } from "./writer.js";

export function renderPageLinks(rootNamespace: string): string {
  const context = `global::${rootNamespace}.IRequestContext`;
  return csharpFile(
    rootNamespace,
    `/// <summary>Builds links to other pages of the list a request asks for.</summary>
public static class PageLinks
{
    /// <summary>
    /// The path and query of the request, with the named query values replaced. Other values are
    /// kept as sent. The link is relative, so a client reads it against the address it called.
    /// </summary>
    /// <param name="request">The request being served.</param>
    /// <param name="query">
    /// The values to set, by the names of the wire, without regard to case. A null value leaves its
    /// name out, as a link to the first page leaves out a continuation token.
    /// </param>
    public static global::System.Uri With(
        this ${context} request,
        params (string Name, string? Value)[] query)
    {
        var (path, sent) = Split(request.PathAndQuery);
        var pairs = new global::System.Collections.Generic.List<string>();
        foreach (var pair in sent)
        {
            if (!global::System.Array.Exists(query, given => Names(pair, given.Name)))
            {
                pairs.Add(pair);
            }
        }

        foreach (var (name, value) in query)
        {
            if (value is not null)
            {
                pairs.Add(
                    global::System.Uri.EscapeDataString(name) + "=" + global::System.Uri.EscapeDataString(value));
            }
        }

        return new global::System.Uri(
            pairs.Count == 0 ? path : path + "?" + string.Join('&', pairs),
            global::System.UriKind.Relative);
    }

    /// <summary>
    /// The first value of a query name of the request, such as a cursor a link carries that the
    /// spec does not declare. Null when the name was not sent.
    /// </summary>
    public static string? QueryValue(this ${context} request, string name)
    {
        foreach (var pair in Split(request.PathAndQuery).Query)
        {
            if (Names(pair, name))
            {
                var at = pair.IndexOf('=');
                return at < 0 ? "" : Decode(pair.Substring(at + 1));
            }
        }

        return null;
    }

    private static (string Path, string[] Query) Split(string pathAndQuery)
    {
        var at = pathAndQuery.IndexOf('?');
        return at < 0
            ? (pathAndQuery, global::System.Array.Empty<string>())
            : (pathAndQuery.Substring(0, at),
                pathAndQuery.Substring(at + 1).Split('&', global::System.StringSplitOptions.RemoveEmptyEntries));
    }

    private static bool Names(string pair, string name)
    {
        var at = pair.IndexOf('=');
        return string.Equals(
            Decode(at < 0 ? pair : pair.Substring(0, at)),
            name,
            global::System.StringComparison.OrdinalIgnoreCase);
    }

    private static string Decode(string text) =>
        global::System.Uri.UnescapeDataString(text.Replace('+', ' '));
}`,
  );
}
