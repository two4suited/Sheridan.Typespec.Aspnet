// A class for each group of operations, mapping its routes to named handlers.
import type { OperationModel } from "../../model/types.js";
import type { ServiceName } from "../../naming/services.js";
import type { RenderedFile } from "../shared/models.js";
import type { Condition, Routing, Segment } from "../shared/routes.js";
import { csharpFile, stringLiteral } from "../shared/writer.js";

const builder = "global::Microsoft.AspNetCore.Builder";
const routeBuilder = `${builder}.EndpointRouteBuilderExtensions`;
const groupType = "global::Microsoft.AspNetCore.Routing.RouteGroupBuilder";
const withTags = "global::Microsoft.AspNetCore.Http.OpenApiRouteHandlerBuilderExtensions.WithTags";
const withMetadata = `${builder}.RoutingEndpointConventionBuilderExtensions.WithMetadata`;

const mapMethods: Record<Exclude<OperationModel["verb"], "head">, string> = {
  get: "MapGet",
  put: "MapPut",
  post: "MapPost",
  patch: "MapPatch",
  delete: "MapDelete",
};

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

function condition(rootNamespace: string, found: Condition): string[] {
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
      `new global::Microsoft.AspNetCore.Http.Metadata.AcceptsMetadata(new string[] { ${list(accepted)} })`,
    );
  }
  return metadata;
}

/** Renders the endpoint class of every group. */
export function renderEndpoints(
  rootNamespace: string,
  services: ServiceName[],
  routing: Routing,
): RenderedFile[] {
  return services.map((service) => {
    const { name, file, map, handlers } = service.endpoints;
    const routes = service.operations.map((o) => routing.routes.get(o.operation)!);
    const prefix = commonPrefix(routes.map((route) => route.segments));
    const tags = service.group.tags ?? [service.group.name].filter(Boolean);

    const mappings = service.operations.map(({ operation }, index) => {
      const pattern = stringLiteral(template(routes[index].segments.slice(prefix)));
      const call =
        operation.verb === "head"
          ? `${routeBuilder}.MapMethods(group, ${pattern}, new string[] { "HEAD" }, ${handlers[index]})`
          : `${routeBuilder}.${mapMethods[operation.verb]}(group, ${pattern}, ${handlers[index]})`;
      const found = routing.conditions.get(operation);
      // Tags of an endpoint replace those of its group, so they are repeated.
      const own = operation.tags && [...new Set([...tags, ...operation.tags])];
      if (!found && !own) return `        ${call};`;
      const lines = [`        var endpoint${index} = ${call};`];
      if (own) lines.push(`        ${withTags}(endpoint${index}, ${list(own)});`);
      if (found) {
        lines.push(
          `        ${withMetadata}(`,
          `            endpoint${index},`,
          condition(rootNamespace, found)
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
      ...mappings,
      "        return group;",
      "    }",
      "",
      handlers
        .map(
          (handler) =>
            `    private static global::System.Threading.Tasks.Task<global::Microsoft.AspNetCore.Http.IResult> ${handler}() =>\n        throw new global::System.NotImplementedException();`,
        )
        .join("\n\n"),
      "}",
    ];
    return { path: file, content: csharpFile(service.namespace, body.join("\n")) };
  });
}
