// A controller for each group of operations, routing requests to thin actions.
import type { Judged } from "../shared/cross-site.js";
import { documentName } from "../shared/documentation.js";
import type { OperationModel } from "../../model/types.js";
import type { ServiceName } from "../../naming/services.js";
import type { Binding, HandlerParameter, Source } from "../shared/binding.js";
import type { Documentation } from "../shared/documentation.js";
import type { RenderedFile } from "../shared/models.js";
import type { Condition, Routing, Segment } from "../shared/routes.js";
import { checksClass, checksClassName } from "../shared/request-checks.js";
import { csharpFile, stringLiteral } from "../shared/writer.js";

const mvc = "global::Microsoft.AspNetCore.Mvc";
const authorization = "global::Microsoft.AspNetCore.Authorization";
const task = "global::System.Threading.Tasks.Task";

const verbs: Record<OperationModel["verb"], string> = {
  get: "HttpGet",
  put: "HttpPut",
  post: "HttpPost",
  patch: "HttpPatch",
  delete: "HttpDelete",
  head: "HttpHead",
};

const attributes: Partial<Record<Source, string>> = {
  route: "FromRoute",
  query: "FromQuery",
  header: "FromHeader",
  body: "FromBody",
};

/** Route parameters MVC takes for its own use. */
const reserved = /^(action|area|controller|handler|page)$/i;
const parameterInRoute = /(?<!\{)(\{(?:\*\*)?)([^{}?*]+)(?=\??\})/g;

/**
 * A new name for each reserved parameter of a route: its own with as many leading `_` as it takes
 * to be unlike the others.
 */
function renames(segments: Segment[]): Map<string, string> {
  const names = segments.flatMap((segment) =>
    [...segment.text.matchAll(parameterInRoute)].map((found) => found[2]),
  );
  const taken = new Set(names.map((name) => name.toLowerCase()));
  return new Map(
    names
      .filter((name) => reserved.test(name))
      .map((name) => {
        let wanted = `_${name}`;
        while (taken.has(wanted.toLowerCase())) wanted = `_${wanted}`;
        return [name, wanted];
      }),
  );
}

/** What an action reads and answers. */
export interface Action {
  binding: Binding;
  /** The arms of the switch over the service's result. */
  arms: string[];
  /** The attributes declaring what the action answers. */
  responses: string[];
  documentation: Documentation;
  /** The policy a caller must meet, or nothing when anyone may call. */
  policy: string | undefined;
  /** The name of the ways to sign in, for an operation that anyone may call but offers some. */
  offer: string | undefined;
  /**
   * Set when cross-site requests are refused: the cookies a request must hold one of to be judged,
   * or none to judge every request.
   */
  crossSite: Judged | undefined;
}

function declaration(
  { source, wireName, type, name, attributes: checks }: HandlerParameter,
  renamed: Map<string, string>,
  rootNamespace: string,
): string {
  const attribute = attributes[source];
  const other = source === "route" ? renamed.get(wireName!) : undefined;
  const sent = other ?? wireName;
  const named = sent === undefined ? "" : `(Name = ${stringLiteral(sent)})`;
  // MVC reads these by rules of its own, so binders read them as Minimal APIs do.
  // The emitter says what is required, as the host can change what MVC makes of nullability.
  const optional = type.endsWith("?") || (source !== "body" && type.endsWith("[]"));
  const required = optional ? "" : "Required";
  const binder =
    source === "cancellation"
      ? undefined
      : `${required}${other === undefined ? "" : "Renamed"}Wire${source === "body" ? "Body" : "Value"}Binder`;
  const list = [
    ...(attribute ? [`${mvc}.${attribute}Attribute${named}`] : []),
    ...(binder
      ? [`${mvc}.ModelBinderAttribute(typeof(global::${rootNamespace}.Requests.${binder}))`]
      : []),
    ...(checks ?? []),
  ];
  return `${list.map((item) => `[${item}] `).join("")}${type} ${name}`;
}

const list = (values: string[]) => values.map(stringLiteral).join(", ");

/** A route template, where square brackets would otherwise name a token. */
const template = (segments: Segment[], renamed: Map<string, string>) =>
  segments
    .map((segment) =>
      segment.text
        .replace(
          parameterInRoute,
          (_, open: string, name: string) => `${open}${renamed.get(name) ?? name}`,
        )
        .replaceAll("[", "[[")
        .replaceAll("]", "]]"),
    )
    .join("/");

/** The leading segments every route of a group starts with, which the controller takes. */
function commonPrefix(routes: Segment[][]): number {
  let length = 0;
  while (
    routes.every(
      (route) =>
        route[length] !== undefined &&
        !route[length].trailing &&
        route[length].text === routes[0][length].text,
    )
  ) {
    length++;
  }
  return length;
}

function conditionAttributes(rootNamespace: string, found: Condition): string[] {
  const routing = `global::${rootNamespace}.Routing`;
  return [
    ...found.values.map(
      (v) =>
        `${routing}.RequiresValueAttribute(${v.in === "header"}, ${stringLiteral(v.name)}, ${stringLiteral(v.value)}, ${v.ignoreCase})`,
    ),
    ...(found.contentTypes.length
      ? [`${routing}.RequiresContentTypeAttribute(${list(found.contentTypes)})`]
      : []),
  ];
}

const conventionName = "DocumentationAttribute";

/** What an endpoint of the same operation is told by calls. */
function metadata({ name, summary, description, operation }: Documentation, tags: string[]) {
  const http = "global::Microsoft.AspNetCore.Http";
  return [
    `new global::Microsoft.AspNetCore.Routing.EndpointNameMetadata(${stringLiteral(name)})`,
    ...(summary ? [`new ${http}.EndpointSummaryAttribute(${stringLiteral(summary)})`] : []),
    ...(description
      ? [`new ${http}.EndpointDescriptionAttribute(${stringLiteral(description)})`]
      : []),
    ...(tags.length ? [`new ${http}.TagsAttribute(${list(tags)})`] : []),
    ...(operation ? [operation] : []),
  ];
}

/**
 * A convention adding to each action what an attribute cannot hold, where OpenAPI reads it as it
 * does for an endpoint.
 */
function convention(described: [action: string, metadata: string[]][]): string[] {
  const models = "global::Microsoft.AspNetCore.Mvc.ApplicationModels";
  return [
    "    /// <summary>Names and describes the actions.</summary>",
    "    [global::System.AttributeUsage(global::System.AttributeTargets.Class)]",
    `    internal sealed class ${conventionName} : global::System.Attribute, ${models}.IControllerModelConvention`,
    "    {",
    `        public void Apply(${models}.ControllerModel controller)`,
    "        {",
    "            foreach (var action in controller.Actions)",
    "            {",
    "                object[] metadata = action.ActionMethod.Name switch",
    "                {",
    ...described.map(([action, items]) =>
      [
        `                    ${stringLiteral(action)} => new object[]`,
        "                    {",
        ...items.map((item) => `                        ${item},`),
        "                    },",
      ].join("\n"),
    ),
    "                    _ => global::System.Array.Empty<object>(),",
    "                };",
    "                foreach (var selector in action.Selectors)",
    "                {",
    "                    foreach (var item in metadata)",
    "                    {",
    "                        selector.EndpointMetadata.Add(item);",
    "                    }",
    "                }",
    "            }",
    "        }",
    "    }",
  ];
}

/**
 * A method that is never called. `AddValidation()` learns which types to check from the calls that
 * map endpoints, so one names the type of each body.
 */
function discovery(bodies: string[]): string[] {
  const builder = "global::Microsoft.AspNetCore.Builder";
  return [
    "    // Never called: it tells AddValidation() which types the actions take.",
    "    internal static void DescribeToValidation(",
    "        global::Microsoft.AspNetCore.Routing.IEndpointRouteBuilder routes)",
    "    {",
    ...bodies.map(
      (type) =>
        `        ${builder}.EndpointRouteBuilderExtensions.MapPost(routes, "", (${type} body) => { });`,
    ),
    "    }",
  ];
}

/** The attribute of an action that refuses cross-site requests. */
function crossSiteAttribute(rootNamespace: string, judged: Judged): string {
  const requests = `global::${rootNamespace}.Requests`;
  if (judged === "cookies") return `${requests}.RefuseCrossSiteCookiesAttribute`;
  const names = Array.isArray(judged) && judged.length ? `(${list(judged)})` : "";
  return `${requests}.RefuseCrossSiteAttribute${names}`;
}

/** Renders the controller of every group. */
export function renderControllers(
  rootNamespace: string,
  services: ServiceName[],
  routing: Routing,
  handle: (service: ServiceName, index: number) => Action,
): RenderedFile[] {
  return services.map((service) => {
    const { name, file, handlers } = service.endpoints;
    /** The types of the bodies, which validation must be told of. */
    const bodies = new Set<string>();
    const tags = service.group.tags ?? [service.group.name].filter(Boolean);
    /** What each action is said to be, by the name of its method. */
    const described: [action: string, metadata: string[]][] = [];
    const routes = service.operations.map((o) => routing.routes.get(o.operation)!);
    const prefix = commonPrefix(routes.map((route) => route.segments));
    const contract = `global::${service.namespace}.${service.name}`;
    // Renamed across the group, so that the controller's route and its actions agree.
    const renamed = renames(routes.flatMap((route) => route.segments));

    const taken = new Set([name, conventionName, "DescribeToValidation", ...handlers]);
    /** The classes checking what actions do not bind. */
    const checkers: string[][] = [];
    const actions = service.operations.map(({ operation, method }, index) => {
      const { binding, arms, responses, documentation, policy, offer, crossSite } = handle(
        service,
        index,
      );
      const own = [...new Set([...tags, ...(operation.tags ?? [])])];
      described.push([handlers[index], metadata(documentation, own)]);
      for (const parameter of binding.parameters) {
        if (parameter.source === "body") bodies.add(parameter.type);
      }
      const route = template(routes[index].segments.slice(prefix), renamed);
      const found = routing.conditions.get(operation);
      // As ASP.NET Core says of a Minimal API handler that takes a body, so that routing refuses
      // another content type in both styles.
      const json = binding.parameters.some((p) => p.source === "body") ? ["application/json"] : [];
      const declared = binding.accepts.length ? binding.accepts : json;
      const accepts = found?.accepted.length ? found.accepted : declared;
      const checks = binding.handChecks.length
        ? checksClassName(handlers[index], taken)
        : undefined;
      if (checks) checkers.push(checksClass(rootNamespace, checks, binding));
      const marks = [
        `${mvc}.${verbs[operation.verb]}Attribute${route || !prefix ? `(${stringLiteral(route)})` : ""}`,
        // Anonymous is said too, so that a fallback policy of the host does not close the operation.
        policy === undefined
          ? `${authorization}.AllowAnonymousAttribute`
          : `${authorization}.AuthorizeAttribute(Policy = ${stringLiteral(policy)})`,
        ...(crossSite ? [crossSiteAttribute(rootNamespace, crossSite)] : []),
        ...(offer === undefined
          ? []
          : [
              `global::${rootNamespace}.Authorization.OffersSignInAttribute(${stringLiteral(offer)})`,
            ]),
        ...(accepts.length ? [`${mvc}.ConsumesAttribute(${list(accepts)})`] : []),
        ...(operation.maxRequestBodySize === undefined
          ? []
          : [`${mvc}.RequestSizeLimitAttribute(${operation.maxRequestBodySize})`]),
        ...(binding.converted
          ? [
              // The shape is named, as an attribute cannot hold it.
              `global::${rootNamespace}.Requests.BodyFormats.ReadAttribute(${list([
                binding.converted.shape.split(".").at(-1)!,
                ...binding.converted.types,
              ])})`,
            ]
          : []),
        ...(operation.body?.kind === "multipart"
          ? [`global::${rootNamespace}.Requests.ReadsOwnFormAttribute`]
          : []),
        ...(found ? conditionAttributes(rootNamespace, found) : []),
        ...(checks ? [`global::${rootNamespace}.Requests.RunsChecksAttribute<${checks}>`] : []),
        ...responses,
      ];
      return [
        ...marks.map((mark) => `    [${mark}]`),
        `    public async ${task}<${mvc}.IActionResult> ${handlers[index]}(`,
        `${binding.parameters.map((p) => `        ${declaration(p, renamed, rootNamespace)}`).join(",\n")})`,
        "    {",
        `        var ${binding.result} = await this._service.${method}(`,
        `${binding.values.map((value) => `            ${value}`).join(",\n")});`,
        `        return ${binding.result} switch`,
        "        {",
        ...arms.map((arm) => `            ${arm},`),
        '            null => throw new global::System.InvalidOperationException("The service returned no result."),',
        "        };",
        "    }",
      ].join("\n");
    });

    const base = template(routes[0].segments.slice(0, prefix), renamed);
    const { version } = service.operations[0].operation;
    const body = [
      `/// <summary>Routes requests to <c>${service.name}</c>.</summary>`,
      `[${mvc}.ApiControllerAttribute]`,
      `[global::${rootNamespace}.Requests.BodilessResponsesAttribute]`,
      `[global::${rootNamespace}.Requests.ValidateArgumentsAttribute]`,
      `[global::${rootNamespace}.Requests.RefusedRequestsAttribute]`,
      `[global::${service.namespace}.${name}.${conventionName}]`,
      // An error the spec gives no body has none, where MVC would describe a problem.
      `[${mvc}.ProducesErrorResponseTypeAttribute(typeof(void))]`,
      ...(prefix ? [`[${mvc}.RouteAttribute(${stringLiteral(base)})]`] : []),
      // The document of the version lists the actions of its controller.
      ...(version
        ? [
            `[${mvc}.ApiExplorerSettingsAttribute(GroupName = ${stringLiteral(documentName(version.value))})]`,
          ]
        : []),
      `public sealed class ${name} : ${mvc}.ControllerBase`,
      "{",
      `    private readonly ${contract} _service;`,
      "",
      "    /// <summary>Takes the service the actions call.</summary>",
      `    public ${name}(${contract} service) => this._service = service;`,
      "",
      // The actions have no documentation comments, whatever a project asks for.
      "#pragma warning disable CS1591",
      actions.join("\n\n"),
      ...checkers.flatMap((found) => ["", ...found]),
      "#pragma warning restore CS1591",
      ...(bodies.size ? ["", ...discovery([...bodies])] : []),
      "",
      ...convention(described),
      "}",
    ];
    return { path: file, content: csharpFile(service.namespace, body.join("\n")) };
  });
}

/** The generated action results for what MVC's do not send. */
export function renderActionResults(rootNamespace: string): string {
  return csharpFile(
    `${rootNamespace}.Responses`,
    `/// <summary>
/// A status without a body. MVC's own status results gain a problem body for an error.
/// </summary>
public sealed class BodilessActionResult(int statusCode)
    : global::Microsoft.AspNetCore.Mvc.IActionResult,
        global::Microsoft.AspNetCore.Mvc.Infrastructure.IStatusCodeActionResult
{
    public int StatusCode { get; } = statusCode;

    int? global::Microsoft.AspNetCore.Mvc.Infrastructure.IStatusCodeActionResult.StatusCode => StatusCode;

    public global::System.Threading.Tasks.Task ExecuteResultAsync(
        global::Microsoft.AspNetCore.Mvc.ActionContext context)
    {
        context.HttpContext.Response.StatusCode = StatusCode;
        return global::System.Threading.Tasks.Task.CompletedTask;
    }
}

/// <summary>A body of bytes with any status.</summary>
public sealed class BytesActionResult(int statusCode, byte[]? body, string contentType)
    : global::Microsoft.AspNetCore.Mvc.IActionResult,
        global::Microsoft.AspNetCore.Mvc.Infrastructure.IStatusCodeActionResult
{
    public int StatusCode { get; } = statusCode;

    int? global::Microsoft.AspNetCore.Mvc.Infrastructure.IStatusCodeActionResult.StatusCode => StatusCode;

    public byte[]? Body { get; } = body;

    public string ContentType { get; } = contentType;

    public global::System.Threading.Tasks.Task ExecuteResultAsync(
        global::Microsoft.AspNetCore.Mvc.ActionContext context) =>
        ((global::Microsoft.AspNetCore.Http.IResult)new BytesHttpResult(StatusCode, Body, ContentType))
            .ExecuteAsync(context.HttpContext);
}

/// <summary>
/// Writes a JSON body with the HTTP JSON options, as Minimal APIs do, where MVC would use its own.
/// </summary>
public sealed class HttpJsonOutputFormatter
    : global::Microsoft.AspNetCore.Mvc.Formatters.IOutputFormatter
{
    // One for each set of options, so for each application.
    private static readonly global::System.Runtime.CompilerServices.ConditionalWeakTable<
        global::System.Text.Json.JsonSerializerOptions,
        global::Microsoft.AspNetCore.Mvc.Formatters.SystemTextJsonOutputFormatter> Known = new();

    private HttpJsonOutputFormatter()
    {
    }

    public static HttpJsonOutputFormatter Instance { get; } = new();

    public bool CanWriteResult(
        global::Microsoft.AspNetCore.Mvc.Formatters.OutputFormatterCanWriteContext context) =>
        For(context).CanWriteResult(context);

    public global::System.Threading.Tasks.Task WriteAsync(
        global::Microsoft.AspNetCore.Mvc.Formatters.OutputFormatterWriteContext context) =>
        For(context).WriteAsync(context);

    private static global::Microsoft.AspNetCore.Mvc.Formatters.SystemTextJsonOutputFormatter For(
        global::Microsoft.AspNetCore.Mvc.Formatters.OutputFormatterCanWriteContext context)
    {
        var json = (global::Microsoft.Extensions.Options.IOptions<global::Microsoft.AspNetCore.Http.Json.JsonOptions>)
            context.HttpContext.RequestServices.GetService(
                typeof(global::Microsoft.Extensions.Options.IOptions<global::Microsoft.AspNetCore.Http.Json.JsonOptions>))!;
        return Known.GetValue(
            json.Value.SerializerOptions,
            static options => new global::Microsoft.AspNetCore.Mvc.Formatters.SystemTextJsonOutputFormatter(options));
    }
}`,
  );
}

/** The generated binders and filter, which bind and check requests as Minimal APIs do. */
export function renderActionBinding(
  rootNamespace: string,
  handChecks: boolean,
  multipart: boolean,
): string {
  // Run after the arguments are checked, so that one problem lists all that is broken.
  const run = handChecks
    ? `
        if (context.ActionDescriptor is ControllerActionDescriptor { MethodInfo: var action }
            && action.GetCustomAttribute<RunsChecksAttribute>() is { } runs)
        {
            await runs.Create(http).Run(found, http.RequestAborted);
        }
`
    : "";
  // MVC reads a form to bind from it, and answers one it cannot read with a validation problem.
  const ownForm = multipart
    ? `
/// <summary>
/// Keeps MVC from reading the form, which the action reads itself, so that one which cannot be read
/// is answered as by a Minimal API.
/// </summary>
[AttributeUsage(AttributeTargets.Method)]
internal sealed class ReadsOwnFormAttribute : Attribute, IResourceFilter
{
    public void OnResourceExecuting(ResourceExecutingContext context)
    {
        context.ValueProviderFactories.RemoveType<FormValueProviderFactory>();
        context.ValueProviderFactories.RemoveType<FormFileValueProviderFactory>();
        context.ValueProviderFactories.RemoveType<JQueryFormValueProviderFactory>();
    }

    public void OnResourceExecuted(ResourceExecutedContext context)
    {
    }
}
`
    : "";
  return csharpFile(
    `${rootNamespace}.Requests`,
    `// Inside the namespace, so that a type in the spec cannot hide these.
using global::System;
using global::System.Collections.Concurrent;
using global::System.Collections.Generic;
using global::System.Globalization;
using global::System.Linq;
using global::System.Reflection;
using global::System.Runtime.CompilerServices;
using global::System.Runtime.ExceptionServices;
using global::System.Text.Json;
using global::System.Threading.Tasks;
using global::Microsoft.AspNetCore.Diagnostics;
using global::Microsoft.AspNetCore.Http;
using global::Microsoft.AspNetCore.Http.Features;
using global::Microsoft.AspNetCore.Mvc;
using global::Microsoft.AspNetCore.Mvc.Controllers;
using global::Microsoft.AspNetCore.Mvc.Filters;
using global::Microsoft.AspNetCore.Mvc.ModelBinding;
using global::Microsoft.AspNetCore.Mvc.ModelBinding.Validation;
using global::Microsoft.Extensions.DependencyInjection;
using global::Microsoft.Extensions.Options;
using global::Microsoft.Extensions.Validation;

/// <summary>
/// Reads a value of the route, query or headers as Minimal APIs do: an empty value is kept,
/// repeated values are joined, and a number or boolean must be one.
/// </summary>
internal class WireValueBinder : IModelBinder
{
    /// <summary>True when a request must send the value.</summary>
    protected virtual bool Required => false;

    /// <summary>True when the route calls the value something else than the request's sender knows.</summary>
    protected virtual bool Renamed => false;

    public Task BindModelAsync(ModelBindingContext bindingContext)
    {
        var request = bindingContext.HttpContext.Request;
        var name = bindingContext.BinderModelName ?? bindingContext.FieldName;
        // What a problem calls it: a renamed route value is the spec's name behind leading '_'.
        var said = Renamed ? name.TrimStart('_') : name;
        string?[] values;
        if (bindingContext.BindingSource == BindingSource.Path)
        {
            // A catch-all that matched nothing holds no text.
            var found = Convert.ToString(
                bindingContext.ActionContext.RouteData.Values.GetValueOrDefault(name),
                CultureInfo.InvariantCulture);
            values = string.IsNullOrEmpty(found) ? [] : [found];
        }
        else
        {
            values = bindingContext.BindingSource == BindingSource.Header
                ? request.Headers[name].ToArray()
                : request.Query[name].ToArray();
        }

        var type = bindingContext.ModelType;
        object? model;
        if (type.IsArray)
        {
            var item = type.GetElementType()!;
            var items = Array.CreateInstance(item, values.Length);
            for (var index = 0; index < values.Length; index++)
            {
                items.SetValue(Read(item, values[index] ?? "", said), index);
            }

            model = items;
        }
        else if (values.Length > 0)
        {
            var text = values.Length == 1 ? values[0] ?? "" : string.Join(",", values);
            model = Read(type, text, said);
        }
        else if (Required)
        {
            throw new UnreadableRequestException($"The value \\"{said}\\" is required.");
        }
        else
        {
            return Task.CompletedTask;
        }

        Bound.Set(bindingContext, model);
        return Task.CompletedTask;
    }

    private static object Read(Type type, string text, string name)
    {
        var held = Nullable.GetUnderlyingType(type) ?? type;
        if (held == typeof(string))
        {
            return text;
        }

        if (held == typeof(bool))
        {
            return bool.TryParse(text, out var flag) ? flag : throw Invalid(name);
        }

        return Type.GetTypeCode(held) switch
        {
            TypeCode.SByte => Number<sbyte>(text, name),
            TypeCode.Int16 => Number<short>(text, name),
            TypeCode.Int32 => Number<int>(text, name),
            TypeCode.Int64 => Number<long>(text, name),
            TypeCode.Byte => Number<byte>(text, name),
            TypeCode.UInt16 => Number<ushort>(text, name),
            TypeCode.UInt32 => Number<uint>(text, name),
            TypeCode.UInt64 => Number<ulong>(text, name),
            TypeCode.Single => Number<float>(text, name),
            TypeCode.Double => Number<double>(text, name),
            TypeCode.Decimal => Number<decimal>(text, name),
            _ => throw new InvalidOperationException($"A value of {held} cannot be read."),
        };
    }

    private static T Number<T>(string text, string name)
        where T : global::System.Numerics.INumber<T> =>
        Parameters.TryNumber<T>(text, out var number) ? number : throw Invalid(name);

    private static UnreadableRequestException Invalid(string name) =>
        new($"The value \\"{name}\\" is not valid.");
}

/// <summary>A value of the route, query or headers that a request must send.</summary>
internal sealed class RequiredWireValueBinder : WireValueBinder
{
    protected override bool Required => true;
}

/// <summary>A route value that MVC takes under its own name for itself.</summary>
internal class RenamedWireValueBinder : WireValueBinder
{
    protected override bool Renamed => true;
}

/// <summary>A renamed route value that a request must send.</summary>
internal sealed class RequiredRenamedWireValueBinder : RenamedWireValueBinder
{
    protected override bool Required => true;
}

/// <summary>A JSON body that a request must send.</summary>
internal sealed class RequiredWireBodyBinder(IOptions<global::Microsoft.AspNetCore.Http.Json.JsonOptions> json)
    : WireBodyBinder(json)
{
    protected override bool Required => true;
}

/// <summary>Reads a JSON body as Minimal APIs do.</summary>
internal class WireBodyBinder(IOptions<global::Microsoft.AspNetCore.Http.Json.JsonOptions> json)
    : IModelBinder
{
    /// <summary>True when a request must send a body.</summary>
    protected virtual bool Required => false;

    public async Task BindModelAsync(ModelBindingContext bindingContext)
    {
        var context = bindingContext.HttpContext;
        var request = context.Request;
        object? model = null;
        if (context.Features.Get<IHttpRequestBodyDetectionFeature>()?.CanHaveBody == true)
        {
            if (!request.HasJsonContentType())
            {
                // Without a detail, as the Minimal API style refuses a media type.
                throw new BadHttpRequestException("A JSON body is expected.", 415);
            }

            try
            {
                model = await request.ReadFromJsonAsync(
                    bindingContext.ModelType, json.Value.SerializerOptions, context.RequestAborted);
            }
            catch (Exception exception) when (exception is JsonException
                || (exception is NotSupportedException && exception.Source == "System.Text.Json"))
            {
                // Also JSON naming no kind of an abstract model.
                throw new UnreadableRequestException("The body cannot be read.", 400, exception);
            }
            catch (InvalidOperationException exception) when (
                exception.Message.Contains("request content type charset", StringComparison.Ordinal))
            {
                throw new UnreadableRequestException("The charset of the body is not known.", 415, exception);
            }
        }

        if (model is null && Required)
        {
            throw new UnreadableRequestException("A body is required.");
        }

        Bound.Set(bindingContext, model);
    }
}

internal static class Bound
{
    /// <summary>Gives the action a value, which MVC is not to check.</summary>
    public static void Set(ModelBindingContext context, object? model)
    {
        if (model is not null)
        {
            context.ValidationState[model] = new ValidationStateEntry { SuppressValidation = true };
        }

        context.Result = ModelBindingResult.Success(model);
    }
}

/// <summary>
/// Keeps a refused request from the exception filters of the host, which Minimal APIs do not run,
/// so that it is answered as there.
/// </summary>
[AttributeUsage(AttributeTargets.Class)]
internal sealed class RefusedRequestsAttribute : Attribute, IExceptionFilter
{
    public void OnException(ExceptionContext context)
    {
        if (context.Exception is BadHttpRequestException or RequestInvalidException)
        {
            // Thrown again once the filters are done, for the middleware to answer.
            context.Result = new Rethrown(ExceptionDispatchInfo.Capture(context.Exception));
            context.ExceptionHandled = true;
        }
    }

    private sealed class Rethrown(ExceptionDispatchInfo exception) : IActionResult
    {
        public Task ExecuteResultAsync(ActionContext context)
        {
            exception.Throw();
            return Task.CompletedTask;
        }
    }
}

${ownForm}/// <summary>
/// Keeps a response of an action without a body, as the spec answers it. A request refused before
/// the action, such as a caller who may not call it, still gets a problem.
/// </summary>
[AttributeUsage(AttributeTargets.Class)]
internal sealed class BodilessResponsesAttribute : Attribute, IResourceFilter
{
    public void OnResourceExecuting(ResourceExecutingContext context)
    {
        var pages = context.HttpContext.Features.Get<IStatusCodePagesFeature>();
        if (pages is not null)
        {
            pages.Enabled = false;
        }
    }

    public void OnResourceExecuted(ResourceExecutedContext context)
    {
    }
}

/// <summary>Checks the arguments of an action with the validation Minimal APIs use.</summary>
[AttributeUsage(AttributeTargets.Class)]
internal sealed class ValidateArgumentsAttribute : Attribute, IAsyncActionFilter
{
    // Found once for each parameter, as for an endpoint.
    private static readonly ConditionalWeakTable<
        ValidationOptions, ConcurrentDictionary<ParameterInfo, IValidatableParameterInfo?>> Known = new();

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var http = context.HttpContext;
        var options = http.RequestServices.GetRequiredService<IOptions<ValidationOptions>>().Value;
        var found = new ValidateContext { ValidationOptions = options, ServiceProvider = http.RequestServices };
        var known = Known.GetOrCreateValue(options);
        foreach (var parameter in context.ActionDescriptor.Parameters)
        {
            if (parameter is ControllerParameterDescriptor { ParameterInfo: var info }
                && known.GetOrAdd(
                    info,
                    asked => options.TryGetValidatableParameterInfo(asked, out var made) ? made : null)
                    is { } checks)
            {
                context.ActionArguments.TryGetValue(parameter.Name, out var value);
                await checks.ValidateAsync(value, found, http.RequestAborted);
            }
        }

${run}
        if (found.ValidationErrors is { Count: > 0 } errors)
        {
            var messages = errors.ToDictionary(
                error => error.Key, error => error.Value.Select(found => found.ErrorMessage).ToArray());
            context.Result = new Invalid(new HttpValidationProblemDetails(messages) { Status = 400 });
            return;
        }

        await next();
    }

    // Written as the validation of Minimal APIs writes it.
    private sealed class Invalid(HttpValidationProblemDetails problem) : IActionResult
    {
        public async Task ExecuteResultAsync(ActionContext context)
        {
            var http = context.HttpContext;
            http.Response.StatusCode = 400;
            var written = new ProblemDetailsContext { HttpContext = http, ProblemDetails = problem };
            foreach (var writer in http.RequestServices.GetServices<IProblemDetailsWriter>())
            {
                // MVC's own writer leaves out the errors, and Minimal APIs do not have it.
                if (writer.GetType().Assembly != typeof(ControllerBase).Assembly
                    && writer.GetType().Namespace?.StartsWith("Microsoft.AspNetCore.Mvc") != true
                    && writer.CanWrite(written))
                {
                    await writer.WriteAsync(written);
                    return;
                }
            }

            await http.Response.WriteAsJsonAsync(problem, http.RequestAborted);
        }
    }
}`,
  );
}
