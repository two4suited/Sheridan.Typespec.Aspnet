// ASP.NET Core route templates, and how operations sharing one are told apart.
import type { Program } from "@typespec/compiler";
import { reportDiagnostic } from "../../lib.js";
import type { ApiModel, OperationModel, TypeRef } from "../../model/types.js";

export interface Segment {
  /** As written in an ASP.NET Core route template. */
  text: string;
  /** True for an optional parameter or a catch-all, which only the end of a route can hold. */
  trailing: boolean;
}

export interface Route {
  segments: Segment[];
  /** Query values written into the route, such as `?kind=a`. */
  query: [name: string, value: string][];
}

/** A value a request must carry to reach an operation. */
export interface RequiredValue {
  in: "query" | "header";
  name: string;
  value: string;
  ignoreCase: boolean;
}

/** What tells an operation apart from the others of its verb and route. */
export interface Condition {
  values: RequiredValue[];
  /** Empty when the content type does not matter. */
  contentTypes: string[];
}

const expression = /\{([+#./;?&]?)([^}]*)\}/g;

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Reads the URI template of an operation. Returns what is wrong when ASP.NET Core cannot map it. */
export function parseRoute(operation: OperationModel): Route | string {
  const literal = (text: string) => text.replaceAll("{", "{{").replaceAll("}", "}}");
  const optional = new Set(
    operation.parameters.filter((p) => p.in === "path" && p.optional).map((p) => p.wireName),
  );
  const names = new Set<string>();
  let path = "";
  let last = 0;
  let problem: string | undefined;
  // Parameters are replaced by markers, so that their text is not read as part of the route.
  const parameters: { text: string; trailing: boolean; whole: boolean }[] = [];
  for (const found of operation.uriTemplate.matchAll(expression)) {
    const [text, operator, variables] = found;
    path += operation.uriTemplate.slice(last, found.index);
    last = found.index + text.length;
    if (operator === "?" || operator === "&") continue;
    if (operator === "#" || operator === "." || operator === ";") {
      return `a path parameter written as "{${operator}…}"`;
    }
    for (const variable of variables.split(",")) {
      const name = decode(variable.replace(/\*$|:\d+$/, ""));
      if (/[{}/?*:=]/.test(name)) return `a path parameter named "${name}"`;
      if (names.has(name.toLowerCase())) problem = `the path parameter "${name}" used twice`;
      names.add(name.toLowerCase());
      const rest = operator === "+";
      const mayBeLeftOut = optional.has(name);
      const marker = `\u0000${parameters.length}\u0000`;
      parameters.push({
        text: `{${rest ? "**" : ""}${name}${mayBeLeftOut && !rest ? "?" : ""}}`,
        trailing: rest || mayBeLeftOut,
        whole: rest || mayBeLeftOut,
      });
      path += operator === "/" ? `/${marker}` : marker;
    }
  }
  path += operation.uriTemplate.slice(last);
  if (problem) return problem;

  const mark = path.indexOf("?");
  const query = (mark < 0 ? "" : path.slice(mark + 1))
    .split("&")
    .filter(Boolean)
    .map((pair): [string, string] => {
      const at = pair.indexOf("=");
      return at < 0 ? [decode(pair), ""] : [decode(pair.slice(0, at)), decode(pair.slice(at + 1))];
    });

  const segments: Segment[] = [];
  for (const part of (mark < 0 ? path : path.slice(0, mark)).split("/").filter(Boolean)) {
    // Odd pieces are the numbers of parameters.
    const pieces = part.split("\u0000");
    const held = pieces.filter((_, index) => index % 2 === 1).map((n) => parameters[Number(n)]);
    if (pieces.some((piece, index) => index > 0 && index < pieces.length - 1 && piece === "")) {
      return "two path parameters with nothing between them";
    }
    if (held.some((p) => p.whole) && (held.length > 1 || pieces[0] || pieces.at(-1))) {
      return "an optional or reserved path parameter that shares its segment";
    }
    segments.push({
      text: pieces
        .map((piece, index) =>
          index % 2 === 1 ? parameters[Number(piece)].text : literal(decode(piece)),
        )
        .join(""),
      trailing: held.some((p) => p.trailing),
    });
  }
  const first = segments.findIndex((segment) => segment.trailing);
  if (first >= 0) {
    const after = segments.slice(first);
    const catchAll = after.findIndex((segment) => segment.text.startsWith("{**"));
    if (after.some((s) => !s.trailing) || (catchAll >= 0 && catchAll !== after.length - 1)) {
      return "an optional or reserved path parameter before the end of the route";
    }
  }
  return { segments, query };
}

/** Routes with the same key match the same requests. ASP.NET Core ignores case. */
function routeKey(operation: OperationModel, route: Route): string {
  const path = route.segments
    .map(({ text }) =>
      text
        .replace(/(?<!\{)\{\*\*[^{}]*\}(?!\})/g, "{**}")
        .replace(/(?<!\{)\{[^{}*]+\}(?!\})/g, "{}")
        .toLowerCase(),
    )
    .join("/");
  return `${operation.verb} /${path}`;
}

/** The text a parameter must have, when the spec allows only one. */
function fixedValue(
  model: ApiModel,
  type: TypeRef,
): { value: string; ignoreCase: boolean } | undefined {
  if (type.kind === "literal") {
    return {
      value: type.text ?? String(type.value),
      ignoreCase: typeof type.value === "boolean",
    };
  }
  if (type.kind !== "enumMember") return undefined;
  const declared = model.types.get(type.enum);
  const member = declared?.kind === "enum" && declared.members.find((m) => m.name === type.member);
  return member ? { value: String(member.value), ignoreCase: false } : undefined;
}

function requiredValues(model: ApiModel, operation: OperationModel, route: Route): RequiredValue[] {
  const written = route.query.map(([name, value]): RequiredValue => ({
    in: "query",
    name,
    value,
    ignoreCase: false,
  }));
  const declared = operation.parameters.flatMap((parameter): RequiredValue[] => {
    if (parameter.optional || (parameter.in !== "query" && parameter.in !== "header")) return [];
    // The content type of a request is compared as such, whatever parameters it carries.
    if (parameter.in === "header" && parameter.wireName.toLowerCase() === "content-type") return [];
    const fixed = fixedValue(model, parameter.type);
    return fixed ? [{ in: parameter.in, name: parameter.wireName, ...fixed }] : [];
  });
  return [...written, ...declared];
}

/** The content types that identify a request for an operation, when its body must be sent. */
function identifyingTypes(operation: OperationModel): string[] {
  const { body } = operation;
  if (!body || body.optional) return [];
  const types = body.contentTypes.map((type) => type.split(";")[0].trim().toLowerCase());
  return types.some((type) => type.includes("*")) ? [] : types;
}

function differInValue(a: RequiredValue[], b: RequiredValue[]): boolean {
  return a.some((first) =>
    b.some((second) => {
      if (first.in !== second.in || first.name.toLowerCase() !== second.name.toLowerCase()) {
        return false;
      }
      return first.ignoreCase || second.ignoreCase
        ? first.value.toLowerCase() !== second.value.toLowerCase()
        : first.value !== second.value;
    }),
  );
}

export interface Routing {
  routes: Map<OperationModel, Route>;
  /** For operations sharing a verb and route. */
  conditions: Map<OperationModel, Condition>;
}

/** Reads every route, and works out how requests reach operations that share one. */
export function planRoutes(program: Program, model: ApiModel): Routing {
  const routes = new Map<OperationModel, Route>();
  const shared = new Map<string, OperationModel[]>();
  const operations = model.services.flatMap((s) => s.groups.flatMap((group) => group.operations));
  for (const operation of operations) {
    const route = parseRoute(operation);
    if (typeof route === "string") {
      reportDiagnostic(program, {
        code: "unsupported-route",
        format: { reason: route },
        target: operation.source,
      });
      continue;
    }
    routes.set(operation, route);
    const key = routeKey(operation, route);
    shared.set(key, [...(shared.get(key) ?? []), operation]);
  }

  const conditions = new Map<OperationModel, Condition>();
  for (const group of shared.values()) {
    if (group.length < 2) continue;
    const found = group.map((operation) => ({
      operation,
      values: requiredValues(model, operation, routes.get(operation)!),
      types: identifyingTypes(operation),
      needsType: false,
    }));
    found.forEach((second, index) => {
      for (const first of found.slice(0, index)) {
        if (differInValue(first.values, second.values)) continue;
        const disjoint =
          first.types.length > 0 &&
          second.types.length > 0 &&
          !first.types.some((type) => second.types.includes(type));
        if (disjoint) {
          first.needsType = second.needsType = true;
          continue;
        }
        reportDiagnostic(program, {
          code: "ambiguous-route",
          format: { operation: second.operation.name, other: first.operation.name },
          target: second.operation.source,
        });
      }
    });
    for (const { operation, values, types, needsType } of found) {
      conditions.set(operation, { values, contentTypes: needsType ? types : [] });
    }
  }
  return { routes, conditions };
}
