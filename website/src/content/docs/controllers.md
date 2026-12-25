---
title: Controllers
description: The controllers the generated server holds.
---

With `style: controllers`, each [service interface](/service-layer/) gets a controller, named after the group: `IWidgetsService` is served by `WidgetsController`. With [`service-style: handlers`](/service-layer/#one-handler-for-each-operation), each operation gets a controller of its own, such as `WidgetsReadController`. `Add<Name>Api()` registers the controllers and `Map<Name>Api()` maps them, so the scaffolded host is the same in both styles. Switching style changes no service interface or model.

```typespec
@route("/widgets")
interface Widgets {
  @route("/{id}") @get read(@path id: string): Widget | NotFoundResponse;
}
```

Shortened, without full type names, the controller is, with the [policy](/authorization/) every operation is put under:

```csharp
[ApiController]
[BodilessResponses] // Keeps declared responses without a body.
[ProducesErrorResponseType(typeof(void))]
[Route("widgets")]
// And the generated filters and conventions described below.
public sealed class WidgetsController : ControllerBase
{
    private readonly IWidgetsService _service;

    public WidgetsController(IWidgetsService service) => this._service = service;

    [HttpGet("{id}")]
    [Authorize(Policy = "Spec.Shop.Widgets.read")] // See Authorization.
    [ProducesResponseType(typeof(Widget), 200, "application/json")]
    [ProducesResponseType(404)]
    public async Task<IActionResult> ReadAsync(
        [FromRoute(Name = "id")] [ModelBinder(typeof(RequiredWireValueBinder))] string id,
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

Requests are read as in the [Minimal API style](/minimal-api/#binding): the same values are accepted and refused, and a service is given the same arguments.

- Actions name where each value comes from, with `[FromRoute]`, `[FromQuery]`, `[FromHeader]` or `[FromBody]`.
- The text of a route, query or header value is read by the generated `WireValueBinder`, or `RequiredWireValueBinder` for one that must be sent, not by MVC's rules, so an empty value is kept and repeated values are joined ([ADR 0088](/decisions/0088-read-controller-values-with-a-generated-binder/)).
- [Form and XML bodies](/minimal-api/#form-and-xml-bodies) are turned into JSON by a filter on the action before MVC binds them.
- `[Consumes]` lists the content types of a body, so that another is refused with 415. `[Produces]` is not used, as each result names its content type ([ADR 0089](/decisions/0089-name-content-types-on-each-result/)).
- A JSON body is read by the generated `WireBodyBinder`, or `RequiredWireBodyBinder`, with the same JSON options and depth as in the Minimal API style. The generated JSON setup is also applied to MVC's JSON options, so your own controllers get it too.

## Responses

Actions return `IActionResult` ([ADR 0087](/decisions/0087-return-iactionresult-from-controller-actions/)). Statuses, headers and bodies are those of the [Minimal API style](/minimal-api/#responses).

| Response | Result |
|---|---|
| JSON body | The status's own type, such as `OkObjectResult`, or `ObjectResult`, written by the generated `HttpJsonOutputFormatter` |
| 200 or 204 without a body | `Ok()` or `NoContent()` |
| Another status below 400 without a body | `StatusCode(...)` |
| Status of 400 or above without a body, or one the service chooses, or a body that is `null` | The generated `BodilessActionResult`, so that MVC adds no problem body |
| Text | `ContentResult` |
| Bytes | The generated `BytesActionResult` |

JSON is read and written with the HTTP JSON options, as in the Minimal API style, so change them with `ConfigureHttpJsonOptions` ([ADR 0110](/decisions/0110-write-controller-json-with-the-http-options/)). MVC's JSON options and output formatters, which your own controllers use, do not change what the generated ones answer.

## Validation and errors

Both styles check the same [constraints](/minimal-api/#validation) and answer a bad request with the same status and [problem](/minimal-api/#errors) ([ADR 0090](/decisions/0090-bind-and-validate-controllers-as-minimal-apis-do/)).

- A filter on each controller validates the arguments with `AddValidation()`'s own rules. MVC's validation does not check them, so `[ApiController]`'s automatic 400 is not what you see.
- An action that constrains a cookie, or a body sent as text, carries `[RunsChecks<…Checks>]`, naming a generated class that reads and checks them. The filter runs it after the arguments, so that one problem lists everything ([ADR 0129](/decisions/0129-run-hand-checks-in-aspnet-validation/)).
- A request that cannot be read gets a problem without errors, whose [`detail` says what was wrong, where that is known](/minimal-api/#errors).
- An action with a multipart body reads the form itself: `ReadsOwnFormAttribute` keeps MVC from reading it, so your own filters find no form values there ([ADR 0196](/decisions/0196-read-multipart-forms-in-the-action-not-in-mvc/)).
- A filter on each action that [refuses cross-site requests](/minimal-api/#cross-site-requests) answers them as the Minimal API style does.
- The binders and filters decide what is refused, so MVC settings of your host, such as its exception filters, do not change these answers.
- Each controller with a body holds a method, `DescribeToValidation`, which is never called. Validation learns from it which types to check.

## Declared responses

Each action declares what it answers, which MVC's API explorer reads:

- `[ProducesResponseType]` for each status: with the type of its body, where it has one, and every content type it may be sent as. A status with several outcomes declares the first.
- `[ProducesDefaultResponseType]` for a default response.
- `[ProducesErrorResponseType(typeof(void))]` on the controller, so that an error without a body is not described as problem details.

Ranges such as `4XX`, and response headers, have no attribute. The [OpenAPI document](#openapi) holds them.

## OpenAPI

With the `openapi` option, on by default, the server serves the same [document](/minimal-api/#openapi) in development, at `/openapi/v1.json`. Each controller holds a convention, `DocumentationAttribute`, which gives its actions the names, summaries, tags and metadata that endpoints are given ([ADR 0091](/decisions/0091-describe-controllers-with-a-convention/)).

## Differences between the styles

Both styles accept the same requests and answer them alike, unless the host's own MVC settings, such as `ReturnHttpNotAcceptable` or global filters, change the answers. The same [tests](https://github.com/two4suited/Sheridan.Typespec.Aspnet/tree/main/test/dotnet) run against each. What differs is inside the host, and is [not covered by the compatibility policy](/compatibility/). Each difference was kept on purpose, and the reasons are in [ADR 0165](/decisions/0165-keep-the-differences-the-mvc-host-brings-to-controllers/):

| Difference | In the `controllers` style |
|---|---|
| What a handler returns, which unit tests see | `IActionResult`, such as `NotFoundObjectResult`, where a Minimal API handler returns typed results. An action called directly is not [authorized](/authorization/) either |
| Endpoint display names, which logs may show | Name the controller and action |
| A path parameter that MVC reserves | Has a leading `_` in the route, which link generation and API explorers see |
| Settings for MVC, such as global filters or `ReturnHttpNotAcceptable` | Apply to the generated controllers as to your own, though not to how [a bad request](#validation-and-errors) is refused |
| The OpenAPI tag of an operation outside any namespace | The controller's name, where Minimal APIs use the application's |
