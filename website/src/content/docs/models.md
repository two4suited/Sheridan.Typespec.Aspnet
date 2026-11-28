---
title: Generated models
description: The C# the emitter writes for your TypeSpec models.
---

The emitter writes one record per model, in its own file. Enums, unions, discriminated models and merge-patch bodies are not generated yet.

```typespec
@service
namespace Demo;

/** A widget. */
model Widget {
  id: string;
  size?: int32 = 2;
  made: utcDateTime;
}

@route("/widgets")
op read(): Widget;
```

```csharp
namespace Demo;

/// <summary>
/// A widget.
/// </summary>
public sealed record Widget
{
    [JsonPropertyName("id")]
    public required string Id { get; init; }

    [JsonPropertyName("size")]
    public int Size { get; init; } = 2;

    [JsonPropertyName("made")]
    [JsonConverter(typeof(UtcDateTimeConverter))]
    public required DateTimeOffset Made { get; init; }
}
```

The real files write attribute and type names in full, such as `global::System.DateTimeOffset`.

Only models used by an operation are generated.

## What to expect

| In TypeSpec | In C# |
|---|---|
| A required property | A `required` property: reading JSON without it fails |
| An optional property | A nullable property, left out of JSON when empty, or its default value |
| `Page<Widget>` | A record named `PageWidget` |
| A model written inline | A record named from where it is used |
| `extends` | Record inheritance |
| `Record<unknown>` | A dictionary of `JsonElement` |
| Dates and durations | `DateTimeOffset` and `TimeSpan`, read and written as the spec says |

Names come from your spec in PascalCase. Use `@friendlyName` to choose one, and see [diagnostics](/diagnostics/) for what cannot be generated.

Choose the namespace and collection type with [options](/options/). The full rules are in the [architecture](/architecture/#models).
