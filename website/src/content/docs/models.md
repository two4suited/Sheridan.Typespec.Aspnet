---
title: Generated models
description: The C# the emitter writes for your TypeSpec models.
---

The emitter writes one record per model, and a type for each enum and union, in their own files.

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

The real files write attribute and type names in full, such as `global::System.DateTimeOffset`. This example also leaves out the validation attributes.

Only models used by an operation are generated.

## Enums and unions

| In TypeSpec | In C# |
|---|---|
| `enum Color { Red, Green }` | An `enum`; only a declared value, exactly as written, is accepted |
| `"small" \| "large" \| string` | A record struct: `Size.Small`, or any other string |
| A union holding unions or enums beside other values, all strings or all numbers, such as `union State { "moving", Done, string }` | One `enum` or record struct with every value |
| `string \| int32` | `union Id(string, int)` |
| A union mixing literals and types, such as `"a" \| 2 \| 3.3 \| true` | A C# union of the types the literals are values of, here `union(string, long, double, bool)`; the literal is not checked when read ([ADR 0159](/decisions/0159-read-unions-by-the-kind-of-value-and-structure/)) |
| A whole number and a fractional one, such as `int32 \| float64` | A C# union; a number that is whole and fits the whole type is read as it |
| `union Pet { Dog, Cat }` | A C# union; each model needs a required property of its own, or else the first whose required properties are all there, and which has no other, is taken |
| `@discriminated` union | A C# union read by its discriminator. In an envelope it is a JSON body, even with a string case, unless you [name a content type](/models/#bodies-that-are-unions) |
| A union holding itself through a model | Refused while [`openapi`](/options/) is on, as [the document cannot describe it](/diagnostics/) |
| `@discriminator` model | An abstract record with a derived record per value. One that no model derives from, and that declares or inherits the property, is an ordinary record holding it. A hierarchy in which a model derives from another and declares a discriminator of its own is read through converters, one for each model that declares one ([ADR 0158](/decisions/0158-read-nested-discriminators-with-a-converter/)). In a versioned service this follows the models of each version |

## Bodies that are unions

A `@discriminated` union in an envelope is always written as a JSON object. TypeSpec lists content types by its cases, such as `text/plain` for a string, and `@typespec/openapi3` documents what TypeSpec lists. The server, and the document it serves, take and send `application/json` only. A content type you name on the body is left as you named it.

## JSON

Read and write the models with the generated settings, or names, numbers and discriminators may behave differently:

```csharp
using MyService.Serialization; // your root namespace

builder.Services.AddGeneratedJson(); // done by Add<Name>Api() in a scaffolded host

// Or for your own options:
JsonSetup.Configure(options);
```

Property names must match the spec exactly, unknown properties are ignored, and numbers sent as text are refused. A `float` or `double` that is `NaN`, infinite or too large, such as `1e400`, throws `JsonException`.

## Validation

Constraints such as `@maxLength(4)` or `@minValue(1)` become attributes on the properties. The [generated server](/minimal-api/#validation) checks them, in either style. Elsewhere, use `Validator.TryValidateObject(value, context, results, validateAllProperties: true)`, which checks one object and not the models inside it. Without the last argument, only required properties are checked. Constraints on what arrays, dictionaries, unions and additional properties hold are checked too, by attributes on the property holding them ([how errors are listed](/minimal-api/#validation)). `Validator` runs those as well, and the models in a dictionary or in a list of lists. The served OpenAPI document does not describe constraints on held values.

## Requests and responses

Properties hidden from a request by `@visibility` are not on the request record, so a client cannot set them. Where that leaves a body with no property, such as in a `GET` with `@bodyRoot`, the body may be left out. You get `Widget` for responses and `WidgetCreate`, `WidgetUpdate` or, for `PUT`, `WidgetCreateOrUpdate` for requests that differ. A union or `@discriminator` model that hides properties is copied whole: `PetCreate`, with `DogCreate` and `CatCreate`. A derived model cannot hide a property its base shows. In a merge patch, each model deriving from a `@discriminator` model is patched too, as `DogMergePatchUpdate`, so a body is read as the one its discriminator names. A list of the discriminated base inside a patch is replaced whole, so each model in it is read as the one its discriminator names, as `DogMergePatchUpdateReplaceOnly`, and needs what a create needs. A model deriving from the base that holds a model or a union of models, and a list of a derived model rather than of the base, are reported as errors. A property of such a derived model that holds a model or a union of models, and a derived model that is a case of a `@discriminated` union, are reported as errors.

For `MergePatchUpdate<Widget>`, check whether a property was sent before using it:

```csharp
if (patch.Name.IsSet)
{
    widget = widget with { Name = patch.Name.Value };
}
```

## What to expect

| In TypeSpec | In C# |
|---|---|
| A required property | A `required` property: reading JSON without it fails |
| An optional property | A nullable property, left out of JSON when empty, or its default value |
| A default value | The initial value of the property: text, numbers, booleans, `null`, enum members, lists of these, and dates, times and durations written with `fromISO`. Others are [reported](/diagnostics/). A merge-patch body applies none |
| `@secret` on a property or its scalar | `ToString()` of the model, of the parts of a multipart body and of a result with a secret header prints `***` for the value, so that logging the model does not log it, and the served document shows a secret text with `format: password`. It hides nothing else: JSON holds the value |
| `Page<Widget>` | A record named `PageWidget` |
| A model written inline | A record named from where it is used |
| `extends` | Record inheritance |
| A property redeclared by a derived model | An `override`, when the C# type, encoding and JSON name stay the same, or when a literal narrows an enum or open-set property of the base, as `kind: "cat"` over `kind: PetKind`, which keeps the enum; otherwise an error |
| `Record<T>` | A dictionary, with dates and other encoded values read as the spec says |
| A list with `@encode(ArrayEncoding.…)` | One JSON string whose items are joined by a comma, space, pipe or newline, for items of text, string enums and unions of strings, and not for nullable items or numeric enums ([ADR 0154](/decisions/0154-generate-delimited-array-encodings/)) |
| `...Record<T>` in a model | An `AdditionalProperties` dictionary of `T`, or of `JsonElement` for `unknown` |
| Dates and durations | `DateTimeOffset` and `TimeSpan`, read and written as the spec says, also in a [body that is not a model](/minimal-api/#bodies-that-are-not-models). The generated JSON settings read and write the usual formats in your own types too |

Names come from your spec in PascalCase. Use `@friendlyName` to choose one, and see [diagnostics](/diagnostics/) for what cannot be generated.

Choose the namespace and collection type with [options](/options/). The full rules are in the [architecture](/architecture/#models).
