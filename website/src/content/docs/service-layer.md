---
title: Service layer
description: Where your code goes.
---

:::note[Not available yet]
This describes the design. Service generation is planned for milestone M2.
:::

The emitter will generate one interface per TypeSpec interface. You will implement it in the host project, which is created once and never overwritten.

```csharp
public union ReadWidgetResult(ReadWidgetResult.Ok, ReadWidgetResult.NotFound)
{
    public sealed record Ok(Widget Body);
    public sealed record NotFound(Error Body);
}

public interface IWidgetsService
{
    Task<ReadWidgetResult> ReadAsync(string id, CancellationToken cancellationToken);
}
```

Each response in the spec is one case of the result, so the compiler knows every outcome. A streaming success case holds an `IAsyncEnumerable<T>`.

Register each implementation in `Program.cs`. Startup fails and prints the missing line if you forget.

See [the architecture](/architecture/#service-contract) for the rules.
