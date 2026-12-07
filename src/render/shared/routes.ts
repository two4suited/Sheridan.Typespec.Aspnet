// ASP.NET Core route templates, and how operations sharing one are told apart.
import type { Program } from "@typespec/compiler";
import { reportDiagnostic } from "../../lib.js";
import type { ApiModel, OperationModel, ServiceModel, TypeRef } from "../../model/types.js";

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
  /** The content types of every operation told apart by one, this one included. */
  accepted: string[];
}

const expression = /\{([+#./;?&]?)([^}]*)\}/g;

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** A segment of a route that holds only text. */
function literalSegment(text: string): Segment {
  return { text: decode(text).replaceAll("{", "{{").replaceAll("}", "}}"), trailing: false };
}

/**
 * The path of a server URL, without its last `/`. A URL that does not start with `/` starts with
 * its host, or with a parameter standing for one.
 */
function pathOf(url: string): string {
  const [address] = url.split(/[?#]/);
  const rest = address.replace(/^([^/]*:)?\/\//, "");
  const from = rest !== address || !address.startsWith("/") ? rest.indexOf("/") : 0;
  return from < 0 ? "" : rest.slice(from).replace(/\/+$/, "");
}

/**
 * The segments every route of a service starts with: the path its servers agree on. Nothing is
 * added, with a warning, when they differ or the path holds a parameter.
 */
function serverPrefix(program: Program, service: ServiceModel): Segment[] {
  const paths = [...new Set(service.servers.map((server) => pathOf(server.url)))];
  if (paths.length > 1 || paths[0]?.includes("{")) {
    reportDiagnostic(program, {
      code: "server-path-ignored",
      format: { paths: paths.map((path) => `"${path || "/"}"`).join(", ") },
      target: service.source,
    });
    return [];
  }
  return (paths[0] ?? "").split("/").filter(Boolean).map(literalSegment);
}

/** Reads the URI template of an operation. Returns what is wrong when ASP.NET Core cannot map it. */
export function parseRoute(operation: OperationModel, model: ApiModel): Route | string {
  const literal = (text: string) => text.replaceAll("{", "{{").replaceAll("}", "}}");
  const optional = new Set(
    operation.parameters.filter((p) => p.in === "path" && p.optional).map((p) => p.wireName),
  );
  const names = new Set<string>();
  let path = "";
  let last = 0;
  let problem: string | undefined;
  // Parameters are replaced by markers, so that their text is not read as part of the route.
  const parameters: { text: string; trailing: boolean; whole: boolean; list: boolean }[] = [];
  for (const found of operation.uriTemplate.matchAll(expression)) {
    const [text, operator, variables] = found;
    path += operation.uriTemplate.slice(last, found.index);
    last = found.index + text.length;
    if (operator === "?" || operator === "&") continue;
    if (operator === "#") return `a path parameter written as "{${operator}…}"`;
    for (const variable of variables.split(",")) {
      const name = decode(variable.replace(/\*$|:\d+$/, ""));
      if (/[{}/?*:=]/.test(name)) return `a path parameter named "${name}"`;
      if (names.has(name.toLowerCase())) problem = `the path parameter "${name}" used twice`;
      names.add(name.toLowerCase());
      const input = operation.parameters.find((p) => p.in === "path" && p.wireName === name);
      let type = input?.type;
      while (type?.kind === "nullable") type = type.type;
      // A list, record or model that is exploded is written as several parts.
      const parts =
        !!input?.explode &&
        (type?.kind === "array" ||
          type?.kind === "record" ||
          (type?.kind === "named" && model.types.get(type.id)?.kind === "model"));
      // Each part of an exploded path-style value is a segment of its own.
      const rest = operator === "+" || (operator === "/" && parts);
      const mayBeLeftOut = optional.has(name);
      // The value follows a label or a matrix name in its segment, which a later part cannot split.
      if (mayBeLeftOut && (operator === "." || operator === ";")) {
        return `an optional path parameter written as "{${operator}…}"`;
      }
      // The lead is decoded with the rest of the text, so a "%" in the name is written as "%25".
      // The names of an exploded record or model are its own, so a matrix has none to write.
      const named = parts && type?.kind !== "array";
      const lead =
        operator === "."
          ? "."
          : operator === ";"
            ? named && parts
              ? ";"
              : `;${name.replaceAll("%", "%25")}=`
            : "";
      // An exploded list of a label or matrix is told apart from what comes before it only by
      // its name, and ASP.NET Core matches the parts of a segment from the right.
      const list = (operator === "." || operator === ";") && parts;
      const marker = `\u0000${parameters.length}\u0000`;
      parameters.push({
        text: `{${rest ? "**" : ""}${name}${mayBeLeftOut && !rest ? "?" : ""}}`,
        trailing: rest || mayBeLeftOut,
        whole: rest || mayBeLeftOut,
        list,
      });
      path += operator === "/" ? `/${marker}` : `${lead}${marker}`;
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
    if (held.some((p, index) => p.list && index > 0)) {
      return "an exploded label or matrix list after another parameter in its segment";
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

/** True when a route ends in a catch-all, which takes every segment from there on. */
const endsOpen = (route: Route) =>
  route.segments.length > 0 && shape(route.segments.at(-1)!).kind === "catch-all";

/**
 * True when some path matches both routes, ignoring case. A route that ends in a catch-all
 * matches any route with at least as many segments, as far as the part before it agrees.
 */
function overlap(a: Route, b: Route): boolean {
  const open = endsOpen(a) || endsOpen(b);
  // The shorter of two open routes holds the other's.
  const [wide, other] =
    endsOpen(a) && (!endsOpen(b) || a.segments.length <= b.segments.length) ? [a, b] : [b, a];
  if (
    open ? other.segments.length < wide.segments.length : a.segments.length !== b.segments.length
  ) {
    return false;
  }
  const limit = open ? wide.segments.length - 1 : a.segments.length;
  return wide.segments.slice(0, limit).every((segment, index) => {
    const first = shape(segment);
    const second = shape(other.segments[index]);
    // A catch-all of the other route takes this segment and the rest.
    if (second.kind === "catch-all") return true;
    if (first.kind !== second.kind) return false;
    // Parameters match any text; literal text must agree at both ends.
    const agree = (x: string, y: string, ends: "startsWith" | "endsWith") =>
      x[ends](y) || y[ends](x);
    if (first.kind === "literal") return first.start === second.start;
    return (
      agree(first.start, second.start, "startsWith") && agree(first.end, second.end, "endsWith")
    );
  });
}

/** What a segment is, and the literal text it starts and ends with. */
function shape({ text }: Segment) {
  // Doubled braces are literal text, so they are set aside while parameters are found.
  const parts = text
    .toLowerCase()
    .replaceAll("{{", "\u0001")
    .replaceAll("}}", "\u0002")
    .split(/(\{[^{}]*\})/);
  const [start, end] = [parts[0], parts.at(-1)!];
  if (parts.length === 1) return { kind: "literal", start, end };
  const whole = parts.length === 3 && !start && !end;
  if (!whole) return { kind: "complex", start, end };
  return { kind: parts[1].startsWith("{**") ? "catch-all" : "parameter", start, end };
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
  const operations = model.services.flatMap((service) => {
    const prefix = serverPrefix(program, service);
    return service.groups.flatMap((group) =>
      group.operations.map((operation) => ({ operation, prefix })),
    );
  });
  for (const { operation, prefix } of operations) {
    const route = parseRoute(operation, model);
    if (typeof route === "string") {
      reportDiagnostic(program, {
        code: "unsupported-route",
        format: { reason: route },
        target: operation.source,
      });
    } else {
      const { version } = operation;
      // A server path that is ignored does not tell the versions apart, so the route does.
      const unsaid = version?.prefix || (version?.server && prefix.length === 0);
      const own = unsaid ? [literalSegment(encodeURIComponent(version.value))] : [];
      routes.set(operation, { ...route, segments: [...prefix, ...own, ...route.segments] });
    }
  }

  const found = [...routes].map(([operation, route]) => ({
    operation,
    route,
    values: requiredValues(model, operation, route),
    types: identifyingTypes(operation),
    needsType: false,
    /** Operations whose routes can take the same request, and those that theirs can. */
    set: undefined as Set<OperationModel> | undefined,
  }));
  found.forEach((second, index) => {
    for (const first of found.slice(0, index)) {
      if (first.operation.verb !== second.operation.verb) continue;
      if (!overlap(first.route, second.route)) continue;
      const set = first.set ?? new Set([first.operation]);
      for (const operation of second.set ?? [second.operation]) set.add(operation);
      for (const other of found) {
        if (set.has(other.operation)) other.set = set;
      }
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

  const conditions = new Map<OperationModel, Condition>();
  for (const { operation, values: all, types, needsType, set } of found) {
    // A version sent in the query or a header is checked even where no other operation competes,
    // so that no version answers a request for another.
    const versions = operation.version?.required ?? [];
    if (!set && versions.length === 0) continue;
    const values = set
      ? all
      : all.filter((value) =>
          versions.some(
            (v) => v.in === value.in && v.name.toLowerCase() === value.name.toLowerCase(),
          ),
        );
    // ASP.NET Core takes "+json" types for JSON, so each operation is offered every type of the
    // set, and the condition alone chooses between them.
    const accepted = needsType
      ? found
          .filter((other) => other.needsType && set!.has(other.operation))
          .flatMap((o) => o.types)
      : [];
    conditions.set(operation, {
      values,
      contentTypes: needsType ? types : [],
      accepted: [...new Set(accepted)],
    });
  }
  return { routes, conditions };
}
