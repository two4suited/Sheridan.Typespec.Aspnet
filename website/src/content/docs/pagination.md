---
title: Pagination
description: Operations marked @list, and links between their pages.
---

TypeSpec's paging decorators say which values of an operation page through a list. They change nothing on the wire: `@offset`, `@pageIndex`, `@pageSize` and `@continuationToken` parameters are ordinary inputs of your service, and `@pageItems`, the links and a response token are ordinary properties and headers of its result. Your service does the paging.

```typespec
model WidgetPage {
  @pageItems items: Widget[];
  @nextLink next?: url;
}

@route("/widgets")
interface Widgets {
  @list @get list(@query @offset skip?: int32 = 0, @query @pageSize top?: int32 = 20): WidgetPage;
}
```

## Links

A spec with a `@list` operation gets a class `PageLinks`, in the root namespace, that builds a link from the request being served:

```csharp
public class WidgetsService(IRequestContext request, IWidgetStore store) : IWidgetsService
{
    public async Task<WidgetsListResult> ListAsync(int skip, int top, CancellationToken cancellationToken)
    {
        var (items, more) = await store.ReadAsync(skip, top, cancellationToken);
        return new WidgetsListResult.Ok(new WidgetPage
        {
            Items = items,
            Next = more
                ? request.With(("skip", (skip + top).ToString(CultureInfo.InvariantCulture)))
                : null,
        });
    }
}
```

| Method | Does |
|---|---|
| `request.With((name, value), …)` | The path and query of the request, with those query values replaced. A `null` value leaves its name out |
| `request.QueryValue(name)` | A query value as sent, for a cursor of your own that the spec does not declare |

- Names are those of the wire, such as `page-size`, and match without regard to case. Values are escaped for you; write numbers with the invariant culture.
- Other query values are kept as sent, so a filter stays on the next page.
- A link is relative, such as `/widgets?skip=20`, so it holds behind a proxy that keeps the path. A client reads it against the address it called. For an absolute link, add your public address in your service.
- A path base is included. A proxy that changes the path must say so, for example with ASP.NET Core's forwarded headers.

In a test of your service, give `PathAndQuery` on your `IRequestContext`.

## Tokens

A continuation token is whatever your service writes and reads back. A client can change it, so check it like any input, and sign or encrypt it if it holds something a caller must not choose.

A token in a header is declared on both sides, as `@header("x-token") @continuationToken token?: string` on the parameter and on a response property. It is not part of a link.
