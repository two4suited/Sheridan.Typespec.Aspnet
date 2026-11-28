---
title: Service layer
description: Where your code goes.
---

:::note[Partly available]
Interfaces, result types and the request context are generated. Nothing calls them yet: endpoints, controllers, the host project and registration are planned for milestones M2 to M4.
:::

![Planned flow: a request is bound and validated by generated code, which calls your service. The service returns one case of a result union, and a generated switch turns it into an HTTP response](/images/request-flow.png)

The emitter writes one interface per TypeSpec interface, and a result type per operation:

```typespec
@route("/widgets")
interface Widgets {
  @get read(@path id: string, @query limit?: int32):
    | { @body widget: Widget; @header etag: string }
    | { @statusCode status: 404 };
}
```

```csharp
public interface IWidgetsService
{
    Task<WidgetsReadResult> ReadAsync(
        string id, int? limit, CancellationToken cancellationToken);
}

public union WidgetsReadResult(WidgetsReadResult.Ok, WidgetsReadResult.NotFound)
{
    public sealed record Ok(Widget Body, string Etag);
    public sealed record NotFound;
}
```

Implement the interface and return one case:

```csharp
public Task<WidgetsReadResult> ReadAsync(
    string id, int? limit, CancellationToken cancellationToken) =>
    Task.FromResult<WidgetsReadResult>(
        store.Find(id) is { } widget
            ? new WidgetsReadResult.Ok(widget, widget.Version)
            : new WidgetsReadResult.NotFound());
```

Each response in the spec is one case, so a `switch` that leaves one out gets a compiler warning.

| In TypeSpec | In C# |
|---|---|
| An interface `Widgets` with operations | `IWidgetsService`; `@friendlyName` changes the name |
| Operations in a namespace, outside an interface | An interface named after the namespace |
| Parameters and the body | Method parameters, then `CancellationToken` |
| A status range or default response | A case with a `StatusCode` for you to set |
| Response headers | Properties of the case; optional ones come last |

Files, multipart bodies and streams are reported as errors for now.

## The request

Ask for `IRequestContext` in your service's constructor to see who is calling and what was sent:

```csharp
public class WidgetsService(IRequestContext request) : IWidgetsService
{
    public Task<WidgetsReadResult> ReadAsync(
        string id, int? limit, CancellationToken cancellationToken)
    {
        var user = request.User.Identity?.Name;
        request.Headers.TryGetValue("x-tenant", out var tenant);
        request.AddResponseHeader("x-trace", request.TraceIdentifier);
        // ...
    }
}
```

| Member | Gives |
|---|---|
| `User` | The caller, as a `ClaimsPrincipal` |
| `Headers` | Request headers, by name without regard to case |
| `TraceIdentifier`, `Method`, `Path`, `ClientAddress` | Details of the request |
| `AddResponseHeader` | A response header the spec does not declare |

`Headers` is a fresh copy each time you read it, so read it once if you need several. Add response headers before the response starts, and not ones that frame it, such as `Content-Length`.

Register it until the generated setup does so for you:

```csharp
using MyService.Requests; // your root namespace

builder.Services.AddRequestContext();
```

In a test, implement the interface yourself and pass it to the service. Headers declared in the spec arrive as parameters, and are returned in the result.

## Planned

A streaming success case will hold an `IAsyncEnumerable<T>`. You will register each implementation in `Program.cs`, and startup will fail and print the missing line if you forget.

See [the architecture](/architecture/#service-contract) for the rules.
