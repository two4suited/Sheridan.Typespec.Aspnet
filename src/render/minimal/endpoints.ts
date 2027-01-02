// A class for each group of operations, mapping its routes to named handlers.
import type { Judged } from "../shared/cross-site.js";
import { documentName } from "../shared/documentation.js";
import type { OperationModel } from "../../model/types.js";
import type { ServiceName } from "../../naming/services.js";
import type { Binding, HandlerParameter, Source } from "../shared/binding.js";
import type { Documentation } from "../shared/documentation.js";
import type { RenderedFile } from "../shared/models.js";
import type { Condition, Routing, Segment } from "../shared/routes.js";
import type { ResultMapping } from "./results.js";
import { checksClass, checksClassName } from "../shared/request-checks.js";
import { csharpFile, stringLiteral } from "../shared/writer.js";

const builder = "global::Microsoft.AspNetCore.Builder";
const routeBuilder = `${builder}.EndpointRouteBuilderExtensions`;
const groupType = "global::Microsoft.AspNetCore.Routing.RouteGroupBuilder";
const withTags = "global::Microsoft.AspNetCore.Http.OpenApiRouteHandlerBuilderExtensions.WithTags";
const withMetadata = `${builder}.RoutingEndpointConventionBuilderExtensions.WithMetadata`;
const authorization = `${builder}.AuthorizationEndpointConventionBuilderExtensions`;
const withName = `${builder}.RoutingEndpointConventionBuilderExtensions.WithName`;
const withGroupName = `${builder}.RoutingEndpointConventionBuilderExtensions.WithGroupName`;
const openApi = "global::Microsoft.AspNetCore.Http.OpenApiRouteHandlerBuilderExtensions";
const withSummary = `${openApi}.WithSummary`;
const withDescription = `${openApi}.WithDescription`;

const mapMethods: Record<Exclude<OperationModel["verb"], "head">, string> = {
  get: "MapGet",
  put: "MapPut",
  post: "MapPost",
  patch: "MapPatch",
  delete: "MapDelete",
};

const mvc = "global::Microsoft.AspNetCore.Mvc";

const attributes: Partial<Record<Source, string>> = {
  route: "FromRoute",
  query: "FromQuery",
  header: "FromHeader",
  body: "FromBody",
  service: "FromServices",
};

function declaration({
  source,
  wireName,
  type,
  name,
  attributes: checks,
}: HandlerParameter): string {
  const attribute = attributes[source];
  const named = wireName === undefined ? "" : `(Name = ${stringLiteral(wireName)})`;
  const constraints = (checks ?? []).map((check) => `[${check}] `).join("");
  return `${attribute ? `[${mvc}.${attribute}Attribute${named}] ` : ""}${constraints}${type} ${name}`;
}

/** A handler that binds the inputs of an operation, calls its service and maps the result. */
function handler(
  name: string,
  method: string,
  { binding, result }: Handled,
  /** The class checking what is not bound, which the handler takes to have it run. */
  checks: string | undefined,
): string {
  const service = binding.parameters.find((parameter) => parameter.source === "service")!;
  const parameters = [...binding.parameters];
  if (checks) {
    const taken: HandlerParameter = { source: "checks", type: checks, name: binding.checksName };
    parameters.splice(parameters.indexOf(service), 0, taken);
  }
  const list = parameters.map((parameter) => `        ${declaration(parameter)}`);
  const values = binding.values.map((value) => `            ${value}`);
  // Public, so that a handler can be tested on its own. It has no documentation comment, which
  // would replace what the spec says of the operation in OpenAPI.
  return [
    `    public static async global::System.Threading.Tasks.Task<${result.type}> ${name}(`,
    `${list.join(",\n")})`,
    "    {",
    `        var ${binding.result} = await ${service.name}.${method}(`,
    `${values.join(",\n")});`,
    `        return ${binding.result} switch`,
    "        {",
    ...result.arms.map((arm) => `            ${arm},`),
    '            null => throw new global::System.InvalidOperationException("The service returned no result."),',
    "        };",
    "    }",
  ].join("\n");
}

/** What a handler reads and answers. */
export interface Handled {
  binding: Binding;
  result: ResultMapping;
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

/** The calls naming and describing the endpoint held in `endpoint`. */
function describe(endpoint: string, found: Documentation): string[] {
  const { name, summary, description, produces, operation } = found;
  const lines = [`        ${withName}(${endpoint}, ${stringLiteral(name)});`];
  if (summary) lines.push(`        ${withSummary}(${endpoint}, ${stringLiteral(summary)});`);
  if (description) {
    lines.push(`        ${withDescription}(${endpoint}, ${stringLiteral(description)});`);
  }
  if (!operation) return lines;
  lines.push(
    `        ${withMetadata}(`,
    `            ${endpoint},`,
    `${[...produces, operation].map((item) => `            ${item}`).join(",\n")});`,
  );
  return lines;
}

/** The leading segments every route of a group starts with, which the group's builder takes. */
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

const template = (segments: Segment[]) => segments.map((segment) => `/${segment.text}`).join("");

const list = (values: string[]) => values.map(stringLiteral).join(", ");

function condition(rootNamespace: string, found: Condition, bodyType: string): string[] {
  const { values, contentTypes, accepted } = found;
  const routing = `global::${rootNamespace}.Routing`;
  const written = values.map(
    (v) =>
      `new ${routing}.RequiredValue(${v.in === "header"}, ${stringLiteral(v.name)}, ${stringLiteral(v.value)}, ${v.ignoreCase})`,
  );
  const array = (type: string, items: string[]) =>
    items.length
      ? `new ${type}[] { ${items.join(", ")} }`
      : `global::System.Array.Empty<${type}>()`;
  const metadata = [
    `new ${routing}.RequestCondition(`,
    `    ${array(`${routing}.RequiredValue`, written)},`,
    `    ${array("string", contentTypes.map(stringLiteral))})`,
  ];
  // ASP.NET Core answers 415 itself when no operation accepts the content type.
  if (contentTypes.length) {
    metadata[metadata.length - 1] += ",";
    metadata.push(
      `new global::Microsoft.AspNetCore.Http.Metadata.AcceptsMetadata(new string[] { ${list(accepted)} }, ${bodyType})`,
    );
  }
  return metadata;
}

/** Renders the endpoint class of every group. */
export function renderEndpoints(
  rootNamespace: string,
  /** The class of the extensions, which declares the mark of a generated endpoint. */
  extensions: string,
  services: ServiceName[],
  routing: Routing,
  handle: (service: ServiceName, index: number) => Handled,
): RenderedFile[] {
  return services.map((service) => {
    const { name, file, map, handlers } = service.endpoints;
    const routes = service.operations.map((o) => routing.routes.get(o.operation)!);
    const prefix = commonPrefix(routes.map((route) => route.segments));
    const tags = service.group.tags ?? [service.group.name].filter(Boolean);

    const handled = service.operations.map((_, index) => handle(service, index));
    const { version } = service.operations[0].operation;
    const taken = new Set([name, map, ...handlers]);
    const checks = handled.map(({ binding }, index) =>
      binding.handChecks.length ? checksClassName(handlers[index], taken) : undefined,
    );
    const mappings = service.operations.map(({ operation }, index) => {
      const pattern = stringLiteral(template(routes[index].segments.slice(prefix)));
      const call =
        operation.verb === "head"
          ? `${routeBuilder}.MapMethods(group, ${pattern}, new string[] { "HEAD" }, ${handlers[index]})`
          : `${routeBuilder}.${mapMethods[operation.verb]}(group, ${pattern}, ${handlers[index]})`;
      const found = routing.conditions.get(operation);
      // Tags of an endpoint replace those of its group, so they are repeated.
      const own = operation.tags && [...new Set([...tags, ...operation.tags])];
      // A body read by hand declares what it takes, unless the condition does.
      const accepts = found?.accepted.length ? [] : handled[index].binding.accepts;
      const lines = [
        `        var endpoint${index} = ${call};`,
        ...describe(`endpoint${index}`, handled[index].documentation),
      ];
      // Says whose problems are always sent as JSON.
      lines.push(
        `        ${withMetadata}(`,
        `            endpoint${index},`,
        `            new global::${rootNamespace}.${extensions}.GeneratedRoute());`,
      );
      const { policy } = handled[index];
      // Anonymous is said too, so that a fallback policy of the host does not close the operation.
      lines.push(
        policy === undefined
          ? `        ${authorization}.AllowAnonymous(endpoint${index});`
          : `        ${authorization}.RequireAuthorization(endpoint${index}, new string[] { ${stringLiteral(policy)} });`,
      );
      if (own) lines.push(`        ${withTags}(endpoint${index}, ${list(own)});`);
      if (operation.maxRequestBodySize !== undefined) {
        lines.push(
          `        ${withMetadata}(`,
          `            endpoint${index},`,
          `            new global::Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(${operation.maxRequestBodySize}));`,
        );
      }
      if (accepts.length) {
        lines.push(
          `        ${withMetadata}(`,
          `            endpoint${index},`,
          `            new global::Microsoft.AspNetCore.Http.Metadata.AcceptsMetadata(new string[] { ${list(accepts)} }, ${handled[index].binding.bodyType}));`,
        );
      }
      // ASP.NET Core reads "1,5" as 15, and takes NaN, so these are checked as they are sent.
      const numbers = handled[index].binding.parameters.flatMap((parameter) => {
        const found = /^(float|double|decimal)\??(\[\])?$/.exec(parameter.type);
        const { source, wireName } = parameter;
        if (!found || wireName === undefined || !["route", "query", "header"].includes(source)) {
          return [];
        }
        const values = [stringLiteral(source), stringLiteral(wireName)];
        if (found[2]) values.push("true");
        return [
          `            global::${rootNamespace}.Requests.Parameters.Number<${found[1]}>(${values.join(", ")})`,
        ];
      });
      if (numbers.length) {
        lines.push(
          `        global::${rootNamespace}.Requests.Parameters.RequireNumbers(`,
          `            endpoint${index},`,
          `${numbers.join(",\n")});`,
        );
      }
      const { converted } = handled[index].binding;
      if (converted) {
        lines.push(
          `        global::${rootNamespace}.Requests.BodyFormats.Accept(`,
          `            endpoint${index},`,
          `            ${converted.shape},`,
          `            new string[] { ${list(converted.types)} });`,
        );
      }
      const { crossSite, offer } = handled[index];
      if (offer !== undefined) {
        lines.push(
          `        global::${rootNamespace}.Authorization.SignIn.Offer(endpoint${index}, ${stringLiteral(offer)});`,
        );
      }
      // After the body's reader, so that it wraps it and a refused body is not read.
      if (crossSite) {
        const method = crossSite === "cookies" ? "ProtectCookies" : "Protect";
        const names = Array.isArray(crossSite) ? crossSite.map(stringLiteral) : [];
        const values = [`endpoint${index}`, ...names].join(", ");
        lines.push(
          `        global::${rootNamespace}.Requests.CrossSiteRequests.${method}(${values});`,
        );
      }
      if (found) {
        lines.push(
          `        ${withMetadata}(`,
          `            endpoint${index},`,
          condition(rootNamespace, found, handled[index].binding.bodyType!)
            .map((line) => `            ${line}`)
            .join("\n") + ");",
        );
      }
      return lines.join("\n");
    });

    const body = [
      `/// <summary>Maps the routes of <c>${service.name}</c>.</summary>`,
      `public static class ${name}`,
      "{",
      "    /// <summary>Maps the routes in a group of their own.</summary>",
      "    /// <returns>The group, to add conventions to.</returns>",
      `    public static ${groupType} ${map}(`,
      `        this ${groupType} api)`,
      "    {",
      `        var group = ${routeBuilder}.MapGroup(api, ${stringLiteral(template(routes[0].segments.slice(0, prefix)))});`,
      ...(tags.length ? [`        ${withTags}(group, ${list(tags)});`] : []),
      // The document of the version lists the routes of its group.
      ...(version
        ? [`        ${withGroupName}(group, ${stringLiteral(documentName(version.value))});`]
        : []),
      ...mappings,
      "        return group;",
      "    }",
      "",
      // The handlers have no documentation comments, whatever a project asks for.
      "#pragma warning disable CS1591",
      handlers
        .map((name, index) =>
          handler(name, service.operations[index].method, handled[index], checks[index]),
        )
        .join("\n\n"),
      ...checks.flatMap((found, index) =>
        found ? ["", ...checksClass(rootNamespace, found, handled[index].binding)] : [],
      ),
      "#pragma warning restore CS1591",
      "}",
    ];
    return { path: file, content: csharpFile(service.namespace, body.join("\n")) };
  });
}
