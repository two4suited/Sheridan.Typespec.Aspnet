// The switch turning the result a service returns into an HTTP response.
import type { Program } from "@typespec/compiler";
import { reportDiagnostic } from "../../lib.js";
import type { ApiModel, ParameterModel, TypeRef } from "../../model/types.js";
import type { HeaderWriter } from "../shared/headers.js";
import type { ResultCase, ServiceContract } from "../shared/services.js";
import { stringLiteral } from "../shared/writer.js";

const http = "global::Microsoft.AspNetCore.Http";
const results = `${http}.HttpResults`;
const typed = `${http}.TypedResults`;

export interface ResultMapping {
  /** What the handler returns. */
  type: string;
  /** The arms of the switch over the service's result. */
  arms: string[];
}

/** The result types of ASP.NET Core with a body, for the statuses that have one of their own. */
const withBody: Record<number, string> = {
  200: "Ok",
  201: "Created",
  202: "Accepted",
  400: "BadRequest",
  404: "NotFound",
  409: "Conflict",
  422: "UnprocessableEntity",
  500: "InternalServerError",
};

/** Those without one, and the type each answers with. */
const withoutBody: Record<number, [method: string, type: string]> = {
  200: ["Ok()", "Ok"],
  201: ["Created()", "Created"],
  202: ["Accepted((string?)null)", "Accepted"],
  204: ["NoContent()", "NoContent"],
  400: ["BadRequest()", "BadRequest"],
  401: ["Unauthorized()", "UnauthorizedHttpResult"],
  404: ["NotFound()", "NotFound"],
  409: ["Conflict()", "Conflict"],
  422: ["UnprocessableEntity()", "UnprocessableEntity"],
};

const isText = (type: string) => type.toLowerCase().startsWith("text/");

const isJson = (type: string) => /^application\/(?:[\w.-]+\+)?json$/i.test(type.split(";")[0]);

/** At most six types fit a `Results<>`, so more are nested in its last place (ADR 0023). */
function union(types: string[]): string {
  if (types.length === 1) return types[0];
  const held = types.length > 6 ? [...types.slice(0, 5), union(types.slice(5))] : types;
  return `${results}.Results<${held.join(", ")}>`;
}

/** An expression of one of the types, cast through each `Results<>` it is nested in. */
function nested(expression: string, types: string[], index: number): string {
  if (types.length <= 6 || index < 5) return expression;
  const rest = types.slice(5);
  const inner = nested(expression, rest, index - 5);
  return rest.length > 1
    ? `(${union(rest)})${inner.startsWith("(") ? inner : `(${inner})`}`
    : inner;
}

/** True when C# holds the type by reference, so that `?` does not make another type of it. */
function isReference(model: ApiModel, ref: TypeRef): boolean {
  if (ref.kind === "nullable") return isReference(model, ref.type);
  if (ref.kind === "array" || ref.kind === "record") return true;
  if (ref.kind === "literal") return typeof ref.value === "string";
  const builtinReference = (name: string | undefined) =>
    ["string", "bytes", "url"].includes(name ?? "");
  if (ref.kind === "scalar") return builtinReference(ref.name);
  if (ref.kind !== "named") return false;
  const declared = model.types.get(ref.id)!;
  if (declared.kind === "scalar") return builtinReference(declared.builtin);
  return declared.kind === "model";
}

export function resultWriter(
  program: Program,
  model: ApiModel,
  rootNamespace: string,
  headers: HeaderWriter,
) {
  const responses = `global::${rootNamespace}.Responses`;

  /** The result of one case: its type and the expression making it. */
  function respond(
    found: ResultCase,
    value: string,
    context: string,
    operation: ServiceContract["operations"][number],
  ): { type: string; expression: string } | undefined {
    const { response, content } = found.found;
    const member = (name: string) => found.members.find((m) => m.name === name);
    const fixed = typeof response.status === "number" ? response.status : undefined;
    const status = fixed === undefined ? `${value}.StatusCode` : String(fixed);
    const body = content.body && member("Body");
    let type: string;
    let expression: string;

    if (!body) {
      const known = fixed === undefined ? undefined : withoutBody[fixed];
      type = `${results}.${known ? known[1] : "StatusCodeHttpResult"}`;
      expression = known ? `${typed}.${known[0]}` : `${typed}.StatusCode(${status})`;
    } else {
      const sent = content.body!.contentTypes;
      const contentType = sent.find((t) => !t.includes("*"));
      const sentBody = content.body!;
      // A nullable value type is a type of its own, which the result must name.
      const held =
        sentBody.kind === "single" && isReference(model, sentBody.type)
          ? body.type.replace(/\?$/, "")
          : body.type;
      const bare = body.type.replace(/\?$/, "");
      const read = `${value}.Body`;
      if (sent.every(isJson)) {
        const own = fixed === undefined ? undefined : withBody[fixed];
        if (own && contentType?.toLowerCase() === "application/json") {
          type = `${results}.${own}<${held}>`;
          const uri = own === "Created" || own === "Accepted" ? "(string?)null, " : "";
          expression = `${typed}.${own}<${held}>(${uri}${read})`;
        } else {
          type = `${results}.JsonHttpResult<${held}>`;
          expression = `${typed}.Json<${held}>(${read}, contentType: ${stringLiteral(contentType ?? "application/json")}, statusCode: ${status})`;
        }
      } else if (
        !sent.some(isJson) &&
        (bare === "string" || (bare !== "byte[]" && sent.every(isText)))
      ) {
        // Numbers, dates and the like are written as plain text too.
        const text =
          bare === "string" || sentBody.kind !== "single"
            ? read
            : headers(
                {
                  type: sentBody.type,
                  wireName: "body",
                  source: operation.operation.operation.source,
                },
                read,
                body.type,
              );
        if (text === undefined) return undefined;
        type = `${results}.ContentHttpResult`;
        const named = stringLiteral(contentType ?? "text/plain");
        expression = `${typed}.Text(${text}, ${named}, global::System.Text.Encoding.UTF8, ${status})`;
      } else if (bare === "byte[]" && !sent.some(isJson)) {
        type = `${responses}.BytesHttpResult`;
        const named = stringLiteral(contentType ?? "application/octet-stream");
        expression = `new ${type}(${status}, ${read}, ${named})`;
      } else {
        reportDiagnostic(program, {
          code: "unsupported-type",
          format: { kind: `response body sent as ${sent.join(", ")}` },
          target: operation.operation.operation.source,
        });
        return undefined;
      }
    }

    content.headers.forEach((header: ParameterModel, index) => {
      const name = found.found.headers[index];
      const text = headers(header, `${value}.${name}`, member(name)!.type);
      if (text === undefined) return;
      expression = `${responses}.ResponseHeaders.With(${expression}, ${context}, ${stringLiteral(header.wireName)}, ${text})`;
    });
    return { type, expression };
  }

  /** Maps every case of an operation. `value` and `context` are free names in the handler. */
  return function map(
    operation: ServiceContract["operations"][number],
    value: string,
    context: string,
    namespace: string,
  ): ResultMapping {
    const found = operation.cases.flatMap((chosen) => {
      const made = respond(chosen, value, context, operation);
      return made ? [{ chosen, ...made }] : [];
    });
    const types = [...new Set(found.map((item) => item.type))];
    const { name } = operation.operation.result;
    const arms = found.map(({ chosen, type, expression }) => {
      const held = `global::${namespace}.${name}.${chosen.found.name}`;
      const made = nested(expression, types, types.indexOf(type));
      const used = made.includes(`${value}.`);
      return `${held}${used ? ` ${value}` : ""} => ${made}`;
    });
    return {
      type: types.length ? union(types) : `${results}.NoContent`,
      arms,
    };
  };
}
