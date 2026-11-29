// A controller for each group of operations, routing requests to thin actions.
import type { OperationModel } from "../../model/types.js";
import type { ServiceName } from "../../naming/services.js";
import type { Binding, HandlerParameter, Source } from "../shared/binding.js";
import type { RenderedFile } from "../shared/models.js";
import type { Condition, Routing, Segment } from "../shared/routes.js";
import { csharpFile, stringLiteral } from "../shared/writer.js";

const mvc = "global::Microsoft.AspNetCore.Mvc";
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
}

function declaration(
  { source, wireName, type, name, attributes: checks }: HandlerParameter,
  renamed: Map<string, string>,
  rootNamespace: string,
): string {
  const attribute = attributes[source];
  const sent = (source === "route" && renamed.get(wireName!)) || wireName;
  const named = sent === undefined ? "" : `(Name = ${stringLiteral(sent)})`;
  // MVC gives a value type its default when nothing is sent, unless it is told to require one.
  const required =
    (source === "query" || source === "header") &&
    type !== "string" &&
    !type.endsWith("?") &&
    !type.endsWith("[]");
  // MVC reads these by rules of its own, so a binder reads them as Minimal APIs do.
  const text = source === "route" || source === "query" || source === "header";
  const list = [
    ...(attribute ? [`${mvc}.${attribute}Attribute${named}`] : []),
    ...(text
      ? [`${mvc}.ModelBinderAttribute(typeof(global::${rootNamespace}.Requests.WireValueBinder))`]
      : []),
    ...(required ? [`${mvc}.ModelBinding.BindRequiredAttribute`] : []),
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

/** Renders the controller of every group. */
export function renderControllers(
  rootNamespace: string,
  services: ServiceName[],
  routing: Routing,
  handle: (service: ServiceName, index: number) => Action,
): RenderedFile[] {
  return services.map((service) => {
    const { name, file, handlers } = service.endpoints;
    const routes = service.operations.map((o) => routing.routes.get(o.operation)!);
    const prefix = commonPrefix(routes.map((route) => route.segments));
    const contract = `global::${service.namespace}.${service.name}`;
    // Renamed across the group, so that the controller's route and its actions agree.
    const renamed = renames(routes.flatMap((route) => route.segments));

    const actions = service.operations.map(({ operation, method }, index) => {
      const { binding, arms, responses } = handle(service, index);
      const route = template(routes[index].segments.slice(prefix), renamed);
      const found = routing.conditions.get(operation);
      const accepts = found?.accepted.length ? found.accepted : binding.accepts;
      const marks = [
        `${mvc}.${verbs[operation.verb]}Attribute${route || !prefix ? `(${stringLiteral(route)})` : ""}`,
        ...(accepts.length ? [`${mvc}.ConsumesAttribute(${list(accepts)})`] : []),
        ...(binding.converted
          ? [
              // The shape is named, as an attribute cannot hold it.
              `global::${rootNamespace}.Requests.BodyFormats.ReadAttribute(${list([
                binding.converted.shape.split(".").at(-1)!,
                ...binding.converted.types,
              ])})`,
            ]
          : []),
        ...(found ? conditionAttributes(rootNamespace, found) : []),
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
    const body = [
      `/// <summary>Routes requests to <c>${service.name}</c>.</summary>`,
      `[${mvc}.ApiControllerAttribute]`,
      // What the spec answers without a body keeps none.
      `[${mvc}.SkipStatusCodePagesAttribute]`,
      // An error the spec gives no body has none, where MVC would describe a problem.
      `[${mvc}.ProducesErrorResponseTypeAttribute(typeof(void))]`,
      ...(prefix ? [`[${mvc}.RouteAttribute(${stringLiteral(base)})]`] : []),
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
      "#pragma warning restore CS1591",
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
}`,
  );
}

/** The generated model binder, which reads the text of a value as Minimal APIs do. */
export function renderActionBinding(rootNamespace: string): string {
  return csharpFile(
    `${rootNamespace}.Requests`,
    `// Inside the namespace, so that a type in the spec cannot hide these.
using global::System;
using global::System.Collections.Generic;
using global::System.Globalization;
using global::System.Threading.Tasks;
using global::Microsoft.AspNetCore.Mvc.ModelBinding;

/// <summary>
/// Reads a value of the route, query or headers as Minimal APIs do: an empty value is kept,
/// repeated values are joined, and a number or boolean must be one.
/// </summary>
internal sealed class WireValueBinder : IModelBinder
{
    public Task BindModelAsync(ModelBindingContext bindingContext)
    {
        var request = bindingContext.HttpContext.Request;
        var name = bindingContext.BinderModelName ?? bindingContext.FieldName;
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
        if (type.IsArray)
        {
            var item = type.GetElementType()!;
            var items = Array.CreateInstance(item, values.Length);
            for (var index = 0; index < values.Length; index++)
            {
                if (!TryRead(item, values[index] ?? "", out var read))
                {
                    return Refuse(bindingContext, name);
                }

                items.SetValue(read, index);
            }

            bindingContext.Result = ModelBindingResult.Success(items);
        }
        else if (values.Length > 0)
        {
            var text = values.Length == 1 ? values[0] ?? "" : string.Join(",", values);
            if (!TryRead(type, text, out var read))
            {
                return Refuse(bindingContext, name);
            }

            bindingContext.Result = ModelBindingResult.Success(read);
        }

        return Task.CompletedTask;
    }

    private static Task Refuse(ModelBindingContext context, string name)
    {
        context.ModelState.TryAddModelError(context.ModelName, $"The value \\"{name}\\" is not valid.");
        return Task.CompletedTask;
    }

    private static bool TryRead(Type type, string text, out object? value)
    {
        var held = Nullable.GetUnderlyingType(type) ?? type;
        value = text;
        if (held == typeof(string))
        {
            return true;
        }

        if (held == typeof(bool))
        {
            var read = bool.TryParse(text, out var flag);
            value = flag;
            return read;
        }

        return Type.GetTypeCode(held) switch
        {
            TypeCode.SByte => Number<sbyte>(text, out value),
            TypeCode.Int16 => Number<short>(text, out value),
            TypeCode.Int32 => Number<int>(text, out value),
            TypeCode.Int64 => Number<long>(text, out value),
            TypeCode.Byte => Number<byte>(text, out value),
            TypeCode.UInt16 => Number<ushort>(text, out value),
            TypeCode.UInt32 => Number<uint>(text, out value),
            TypeCode.UInt64 => Number<ulong>(text, out value),
            TypeCode.Single => Number<float>(text, out value),
            TypeCode.Double => Number<double>(text, out value),
            TypeCode.Decimal => Number<decimal>(text, out value),
            _ => throw new InvalidOperationException($"A value of {held} cannot be read."),
        };
    }

    private static bool Number<T>(string text, out object? value)
        where T : IParsable<T>
    {
        var read = T.TryParse(text, CultureInfo.InvariantCulture, out var number);
        value = number;
        return read;
    }
}`,
  );
}
