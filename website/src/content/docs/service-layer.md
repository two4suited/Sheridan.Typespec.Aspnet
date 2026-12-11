---
title: Service layer
description: Where your code goes.
---

:::note
[Minimal API](/minimal-api/) handlers, or [controller](/controllers/) actions, call your services and send their results.
:::

![A request is bound and validated by generated code, which calls your service. The service returns one case of a result union, and a generated switch turns it into an HTTP response](/images/request-flow.png)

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

A [file body](/files/) is a `FileContent`, which holds a stream, and a [multipart body](/files/#multipart-bodies) is a record with a property for each part. Streams are reported as errors for now.

## Stubs

The first compile writes a class for each interface to your host project, such as `server/<Name>.Api/Services/WidgetsService.cs`. It builds as it is, and each method throws `NotImplementedException`:

```csharp
public global::System.Threading.Tasks.Task<global::Demo.WidgetsReadResult> ReadAsync(
    string id,
    int? limit,
    global::System.Threading.CancellationToken cancellationToken) =>
    throw new global::System.NotImplementedException();
```

`Use<Name>Api()`, which the scaffolded `Program.cs` calls, turns that exception into a `501 Not Implemented` problem response and logs it. This applies to any `NotImplementedException` thrown after `Use<Name>Api()` in the pipeline, before the response starts.

The file is yours. It is written only when it is missing, so:

- A new interface gets a new stub.
- A new operation does not change an existing stub; the build fails until you add the method.
- If you move or rename the file, every compile writes it again, and the build then fails with the class declared twice. Keep it at its path.
- Turning `mocks` on later changes nothing. Delete a stub to have it written again.

### Sample data

With the `mocks` option on, a new stub returns the success response filled with sample data, written as C# you can edit. Examples in the spec are used where there are some:

```typespec
@opExample(#{ returnType: #{ name: "Sprocket" } })
@get read(@path id: string): Widget;
```

An `@opExample` comes first, then `@example` on a property or type. Other values are made up: required ones only, one item in each collection, with a method for each model. A type is not held inside itself. An operation whose required data cannot be made, such as a model that must contain itself, throws `NotImplementedException`.

Made-up data does not meet patterns or every constraint, so check it where that matters. A malformed date, time, duration or URL in an example is replaced.

## Registration

The first compile writes `Program.cs` with a line for each service, registering its stub:

```csharp
builder.Services.AddScoped<global::Demo.IWidgetsService, global::Demo.Api.Services.WidgetsService>();
```

Change the second type to use your own class. `Program.cs` is yours and is not changed again, so add a line when the spec gains a service or a [validator](/authorization/#api-keys-basic-and-other-http-schemes). If you forget, the app does not start:

```text
System.InvalidOperationException: Register an implementation of each service before building the app:
builder.Services.AddScoped<global::Demo.IPartsService, global::Demo.Api.Services.PartsService>();
```

`Map<Name>Api()` makes this check. Copy the line above `builder.Build()`.

A spec with `ApiKeyAuth`, `BasicAuth` or another HTTP scheme adds a line for each [validator](/authorization/#api-keys-basic-and-other-http-schemes) too, checked in the same way. A spec may also ask your host to [declare policies, or to register a way to sign in](/authorization/).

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
| `PathAndQuery` | The path and query, escaped as in a URL, used to [link between pages](/pagination/) |
| `AddResponseHeader` | A response header the spec does not declare |

`Headers` is a fresh copy each time you read it, so read it once if you need several. Add response headers before the response starts, and not ones that frame it, such as `Content-Length`.

The generated `Add<Name>Api()`, which the scaffolded `Program.cs` calls, registers it.

In a test, implement the interface yourself and pass it to the service. Headers declared in the spec arrive as parameters, and are returned in the result.

## Authorizing against a loaded object

A decorator such as `@requiresPolicy` runs before your service, so it knows the caller and the route, not the object. A rule such as "only the owner may edit" needs the object, which only your service loads. Ask for `IResourceAuthorizer` in the constructor, load the object, and ask it:

```csharp
public class WidgetsService(IWidgetStore store, IResourceAuthorizer authorizer) : IWidgetsService
{
    public async Task<WidgetsUpdateResult> UpdateAsync(
        string id, WidgetUpdate widget, CancellationToken cancellationToken)
    {
        var found = await store.FindAsync(id, cancellationToken);
        if (found is null) return new WidgetsUpdateResult.NotFound(/* ... */);
        if (!await authorizer.AuthorizeAsync(found, "Owner", cancellationToken))
            return new WidgetsUpdateResult.Forbidden(/* ... */);
        // ...
    }
}
```

`AuthorizeAsync(resource, policy)` evaluates a policy your host declares against the caller and the object, through ASP.NET Core's `IAuthorizationService`. Write the policy with an `AuthorizationHandler<TRequirement, TResource>` for the type of the object, and register it as `IAuthorizationHandler`. It returns `true` when the policy succeeds. The policy is asked about the caller the operation signed in, so it cannot choose authentication schemes of its own: a policy that names some throws. A policy that is not declared throws, as in ASP.NET Core, and so does a host that never registered authorization: call `AddAuthorization` to declare the policy. The cancellation token is checked before the policy is asked. Return the failure as a case of your result, such as `403` or `404`, as the spec declares it. It works in both service styles, and `Add<Name>Api()` registers it. In a test, pass your own implementation of the interface.

## One handler for each operation

With `service-style: handlers`, the emitter writes an interface for each operation, with one method, in place of one for each group:

```csharp
public interface IWidgetsReadHandler
{
    Task<WidgetsReadResult> HandleAsync(
        string id, int? limit, CancellationToken cancellationToken);
}
```

The interface is named `I<Group><Operation>Handler`, as `IWidgetsReadHandler`, and its method is always `HandleAsync`. The parameters and the result type are those of the method it replaces, so a handler holds what the service method held. Register each handler: `builder.Services.AddScoped<IWidgetsReadHandler, ReadWidget>();`. `Map<Name>Api()` refuses to start and names each one that is missing, and its error, its documentation and the comments in a new host say handler where the default says service ("handler and validator" where the spec has validators too). A group has no `I<Group>Service`, and each operation has a route class or controller of its own, as `WidgetsReadEndpoints`. A new host has a stub class for each handler. It is the same in both [API styles](/controllers/), with [mocks](/quick-start/), and with the [request](#the-request) and [authorization](#authorizing-against-a-loaded-object) interfaces, which a handler asks for in its constructor.

Choose it for code kept in a class for each use case. Changing the option changes the names of the interfaces, so it is a break for code written against the others.

## Planned

Streams are planned: a streaming success case will hold an `IAsyncEnumerable<T>`.

See [the architecture](/architecture/#service-contract) for the rules.
