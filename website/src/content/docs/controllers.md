---
title: Controllers
description: The controllers the generated server holds.
---

:::caution[Incomplete]
Controllers do not yet match the [Minimal API style](/minimal-api/). See [what is missing](#not-available-yet).
:::

With `style: controllers`, each [service interface](/service-layer/) gets a controller, named after the group: `IWidgetsService` is served by `WidgetsController`. `Add<Name>Api()` registers the controllers and `Map<Name>Api()` maps them, so the scaffolded host is the same in both styles. Switching style changes no service interface or model.

```typespec
@route("/widgets")
interface Widgets {
  @route("/{id}") @get read(@path id: string): Widget | NotFoundResponse;
}
```

Shortened, without full type names, the controller is:

```csharp
[ApiController]
[SkipStatusCodePages]
[Route("widgets")]
public sealed class WidgetsController : ControllerBase
{
    private readonly IWidgetsService _service;

    public WidgetsController(IWidgetsService service) => this._service = service;

    [HttpGet("{id}")]
    public async Task<IActionResult> ReadAsync(
        [FromRoute(Name = "id")] string id,
        CancellationToken cancellationToken)
    {
        var result = await this._service.ReadAsync(id, cancellationToken);
        return result switch
        {
            WidgetsReadResult.Ok found => new OkObjectResult(found.Body)
            {
                DeclaredType = typeof(Widget),
                ContentTypes = { "application/json" },
            },
            WidgetsReadResult.NotFound => new BodilessActionResult(404),
            null => throw new InvalidOperationException("The service returned no result."),
        };
    }
}
```

## Routes

Routes are the same as in the [Minimal API style](/minimal-api/#routes), including server paths and [shared routes](/minimal-api/#shared-routes). A path parameter named `action`, `area`, `controller`, `handler` or `page` appears in the route with a leading `_` (or more, if that name is taken), because MVC takes these names for itself. Clients see no difference.

## Responses

Actions return `IActionResult` ([ADR 0087](/decisions/0087-return-iactionresult-from-controller-actions/)). Statuses, headers and bodies are those of the [Minimal API style](/minimal-api/#responses).

| Response | Result |
|---|---|
| JSON body | The status's own type, such as `OkObjectResult`, or `ObjectResult` |
| 200 or 204 without a body | `Ok()` or `NoContent()` |
| Another status below 400 without a body | `StatusCode(...)` |
| Status of 400 or above without a body, or one the service chooses, or a body that is `null` | The generated `BodilessActionResult`, so that MVC adds no problem body |
| Text | `ContentResult` |
| Bytes | The generated `BytesActionResult` |

## Not available yet

| Missing | Tracked in |
|---|---|
| Form and XML request bodies, which are reported as errors | [Issue 31](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/31) |
| Binding as the spec writes it. MVC's rules apply: for example, an empty query value counts as not sent | [Issue 31](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/31) |
| The same validation and error bodies as Minimal APIs. Bodies nested more than 32 levels deep are answered with 500, and JSON naming no kind of an abstract model is answered with 500 | [Issue 33](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/33) |
| OpenAPI document | [Issue 34](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/34) |
