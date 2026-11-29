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
}

function declaration(
  { source, wireName, type, name, attributes: checks }: HandlerParameter,
  renamed: Map<string, string>,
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
  const list = [
    ...(attribute ? [`${mvc}.${attribute}Attribute${named}`] : []),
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
      const { binding, arms } = handle(service, index);
      const route = template(routes[index].segments.slice(prefix), renamed);
      const found = routing.conditions.get(operation);
      const accepts = found?.accepted.length ? found.accepted : binding.accepts;
      const marks = [
        `${mvc}.${verbs[operation.verb]}Attribute${route || !prefix ? `(${stringLiteral(route)})` : ""}`,
        ...(accepts.length ? [`${mvc}.ConsumesAttribute(${list(accepts)})`] : []),
        ...(found ? conditionAttributes(rootNamespace, found) : []),
      ];
      return [
        ...marks.map((mark) => `    [${mark}]`),
        `    public async ${task}<${mvc}.IActionResult> ${handlers[index]}(`,
        `${binding.parameters.map((p) => `        ${declaration(p, renamed)}`).join(",\n")})`,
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
