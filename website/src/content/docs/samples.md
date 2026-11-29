---
title: Samples
description: One service generated in each server style.
---

The same spec generates both styles. Start from the [quick start](/quick-start/), which writes this spec:

```typespec
import "@typespec/http";

using Http;

@service
@useAuth(NoAuth)
namespace Widgets;

model Widget {
  id: string;
  @minLength(1) name: string;
}

@route("/widgets")
interface Store {
  @get list(): Widget[];
  @post create(@body widget: Widget): Widget;
}
```

## Minimal API

This is the default. In `tspconfig.yaml`:

```yaml
emit:
  - sheridan-typespec-aspnet
options:
  sheridan-typespec-aspnet:
    style: minimal
```

The generated library maps the routes in `StoreEndpoints.cs`. See [Minimal API](/minimal-api/).

## Controllers

```yaml
emit:
  - sheridan-typespec-aspnet
options:
  sheridan-typespec-aspnet:
    style: controllers
```

The generated library holds `StoreController.cs` instead. See [controllers](/controllers/).

## What both share

`IStoreService`, the models and the results are the same, so a service class works with either style:

```csharp
public interface IStoreService
{
    Task<StoreListResult> ListAsync(CancellationToken cancellationToken);

    Task<StoreCreateResult> CreateAsync(Widget widget, CancellationToken cancellationToken);
}
```

The generated files write type names in full.

`Program.cs` and the stubs are the same too, so changing the style later rewrites only the generated library.

## More specs

The repository's [`samples` folder](https://github.com/two4suited/Sheridan.Typespec.Aspnet/tree/main/samples) holds a spec for each feature, each built in both styles before a release. The [Petstore example](/petstore/) shows a larger one.
