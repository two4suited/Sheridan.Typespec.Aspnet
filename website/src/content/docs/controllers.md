---
title: Controllers
description: The controllers the generated server holds.
---

:::caution[Incomplete]
Controllers do not yet fully match the [Minimal API style](/minimal-api/). See [what is missing](#not-available-yet).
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
[ProducesErrorResponseType(typeof(void))]
[Route("widgets")]
public sealed class WidgetsController : ControllerBase
{
    private readonly IWidgetsService _service;

    public WidgetsController(IWidgetsService service) => this._service = service;

    [HttpGet("{id}")]
    [ProducesResponseType(typeof(Widget), 200, "application/json")]
    [ProducesResponseType(404)]
    public async Task<IActionResult> ReadAsync(
        [FromRoute(Name = "id")] [ModelBinder(typeof(WireValueBinder))] string id,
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

## Binding

Requests are read as in the [Minimal API style](/minimal-api/#binding): the same values are accepted and refused, with [one exception](#not-available-yet), and a service is given the same arguments.

- Actions name where each value comes from, with `[FromRoute]`, `[FromQuery]`, `[FromHeader]` or `[FromBody]`.
- The text of a route, query or header value is read by the generated `WireValueBinder`, not by MVC's rules, so an empty value is kept and repeated values are joined ([ADR 0088](/decisions/0088-read-controller-values-with-a-generated-binder/)).
- [Form and XML bodies](/minimal-api/#form-and-xml-bodies) are turned into JSON by a filter on the action before MVC binds them.
- `[Consumes]` lists the content types of a body that is not only JSON. `[Produces]` is not used, as each result names its content type ([ADR 0089](/decisions/0089-name-content-types-on-each-result/)).
- Bodies are read up to 64 levels deep, as in the Minimal API style. `Add<Name>Api()` sets this, and raises MVC's validation and model binding depths to 200; these settings apply to your own controllers too.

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

## Declared responses

Each action declares what it answers, which MVC's API explorer reads:

- `[ProducesResponseType]` for each status: with the type and content type of its body, where it has one. A status with several outcomes declares the first.
- `[ProducesDefaultResponseType]` for a default response.
- `[ProducesErrorResponseType(typeof(void))]` on the controller, so that an error without a body is not described as problem details.

Ranges such as `4XX`, and response headers, have no attribute. They are set on the response, and will be described with the [OpenAPI document](#not-available-yet).

## Not available yet

| Missing | Tracked in |
|---|---|
| The same validation and error bodies as Minimal APIs. For example, errors in a list body are named otherwise, and JSON naming no kind of an abstract model is answered with 500 | [Issue 33](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/33) |
| A request with a required JSON body but neither content nor a content type is answered with 415, not 400 | [Issue 33](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/33) |
| OpenAPI document | [Issue 34](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/34) |
