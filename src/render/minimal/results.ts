// The switch turning the result a service returns into an HTTP response.
import type { Program } from "@typespec/compiler";
import type { ApiModel } from "../../model/types.js";
import type { HeaderWriter } from "../shared/headers.js";
import type { BodyShapes } from "../shared/body-formats.js";
import { arm, responseWriter, type ResultMaker } from "../shared/responses.js";
import type { ServiceContract } from "../shared/services.js";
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

export function resultWriter(
  program: Program,
  model: ApiModel,
  rootNamespace: string,
  headers: HeaderWriter,
  shapes: BodyShapes,
  aot = false,
) {
  const responses = `global::${rootNamespace}.Responses`;

  const maker: ResultMaker = {
    empty({ fixed, code }) {
      const known = fixed === undefined ? undefined : withoutBody[fixed];
      return {
        type: `${results}.${known ? known[1] : "StatusCodeHttpResult"}`,
        expression: known ? `${typed}.${known[0]}` : `${typed}.StatusCode(${code})`,
      };
    },
    json({ fixed, code }, held, body, contentType, _nullable, chosen) {
      const own = fixed === undefined ? undefined : withBody[fixed];
      if (own && !chosen && contentType?.toLowerCase() === "application/json") {
        const uri = own === "Created" || own === "Accepted" ? "(string?)null, " : "";
        return {
          type: `${results}.${own}<${held}>`,
          expression: `${typed}.${own}<${held}>(${uri}${body})`,
        };
      }
      // Native AOT needs the type information, which ASP.NET Core's own result takes only from
      // the options, by reflection.
      if (aot) {
        return {
          type: `${responses}.JsonBodyHttpResult<${held}>`,
          expression: `new ${responses}.JsonBodyHttpResult<${held}>(${code}, ${body}, ${chosen ?? stringLiteral(contentType ?? "application/json")})`,
        };
      }
      return {
        type: `${results}.JsonHttpResult<${held}>`,
        expression: `${typed}.Json<${held}>(${body}, contentType: ${chosen ?? stringLiteral(contentType ?? "application/json")}, statusCode: ${code})`,
      };
    },
    stream: ({ code }, write, contentType) => ({
      type: `global::${rootNamespace}.Streams.StreamHttpResult`,
      expression: `new global::${rootNamespace}.Streams.StreamHttpResult(${code}, ${stringLiteral(contentType)}, ${write})`,
    }),
    text: ({ code }, text, contentType, chosen) => ({
      type: `${results}.ContentHttpResult`,
      expression: `${typed}.Text(${text}, ${chosen ?? stringLiteral(contentType)}, global::System.Text.Encoding.UTF8, ${code})`,
    }),
    file({ code }, file, contentType, chosen) {
      const type = `${responses}.DownloadHttpResult`;
      return {
        type,
        expression: `new ${type}(${code}, ${file}, ${chosen ?? stringLiteral(contentType)})`,
      };
    },
    bytes({ code }, body, contentType, chosen) {
      const type = `${responses}.BytesHttpResult`;
      return {
        type,
        expression: `new ${type}(${code}, ${body}, ${chosen ?? stringLiteral(contentType)})`,
      };
    },
  };
  const respond = responseWriter(program, model, rootNamespace, headers, maker, shapes);

  /** Maps every case of an operation. `value` and `context` are free names in the handler. */
  return function map(
    operation: ServiceContract["operations"][number],
    value: string,
    context: string,
    namespace: string,
  ): ResultMapping {
    const found = respond(operation, value, context);
    const types = [...new Set(found.map((item) => item.type))];
    const arms = found.map(({ chosen, type, expression }) =>
      arm(namespace, operation, chosen, value, nested(expression, types, types.indexOf(type))),
    );
    return {
      type: types.length ? union(types) : `${results}.NoContent`,
      arms,
    };
  };
}
