// The switch turning the result a service returns into an action result (ADR 0087).
import type { Program } from "@typespec/compiler";
import type { ApiModel } from "../../model/types.js";
import type { HeaderWriter } from "../shared/headers.js";
import type { BodyShapes } from "../shared/body-formats.js";
import { arm, documentedCases, responseWriter, type ResultMaker } from "../shared/responses.js";
import type { ServiceContract } from "../shared/services.js";
import { stringLiteral } from "../shared/writer.js";

const mvc = "global::Microsoft.AspNetCore.Mvc";

/**
 * The result types of MVC with a body, for the statuses that have one of their own. 201 is left
 * out, as `CreatedResult` replaces a `Location` header the spec declares.
 */
const withBody: Record<number, string> = {
  200: "OkObjectResult",
  202: "AcceptedResult",
  400: "BadRequestObjectResult",
  404: "NotFoundObjectResult",
  409: "ConflictObjectResult",
  422: "UnprocessableEntityObjectResult",
};

/** A `ControllerBase` helper for each of these statuses without a body. */
const helpers: Record<number, string> = { 200: "Ok()", 204: "NoContent()" };

export function actionResultWriter(
  program: Program,
  model: ApiModel,
  rootNamespace: string,
  headers: HeaderWriter,
  shapes: BodyShapes,
) {
  const type = `${mvc}.IActionResult`;
  const bodiless = (code: string) =>
    `new global::${rootNamespace}.Responses.BodilessActionResult(${code})`;

  const maker: ResultMaker = {
    empty({ fixed, code }) {
      // `[ApiController]` gives an error status result a body, which the spec does not declare.
      if (fixed === undefined || fixed >= 400) {
        return { type, expression: bodiless(code) };
      }
      return { type, expression: `this.${helpers[fixed] ?? `StatusCode(${code})`}` };
    },
    json({ fixed, code }, held, body, contentType, nullable, chosen) {
      const own = fixed === undefined ? undefined : withBody[fixed];
      const location = own === "AcceptedResult" ? "(string?)null, " : "";
      // The declared type keeps the discriminator of a derived model, and the content type is
      // set so that the request cannot choose another.
      // The formatter writes with the HTTP JSON options, not MVC's (ADR 0110).
      const set = [
        ...(own ? [] : [`StatusCode = ${code}`]),
        `DeclaredType = typeof(${held})`,
        `ContentTypes = { ${chosen ?? stringLiteral(contentType ?? "application/json")} }`,
        `Formatters = { global::${rootNamespace}.Responses.HttpJsonOutputFormatter.Instance }`,
      ];
      const made = own ? `${own}(${location}${body})` : `ObjectResult(${body})`;
      const result = `new ${mvc}.${made} { ${set.join(", ")} }`;
      // MVC would answer a null value with 204, where the status of the case must be kept.
      const expression = nullable
        ? `(${body} is null ? (${type})${bodiless(code)} : ${result})`
        : result;
      return { type, expression };
    },
    text({ code }, text, contentType, chosen) {
      const charset = /;\s*charset=/i.test(contentType) ? "" : "; charset=utf-8";
      const sent = chosen
        ? `global::${rootNamespace}.Responses.ResponseContent.WithCharset(${chosen})`
        : stringLiteral(contentType + charset);
      return {
        type,
        expression: `new ${mvc}.ContentResult { Content = ${text}, ContentType = ${sent}, StatusCode = ${code} }`,
      };
    },
    file: ({ code }, file, contentType, chosen) => ({
      type,
      expression: `new global::${rootNamespace}.Responses.DownloadActionResult(${code}, ${file}, ${chosen ?? stringLiteral(contentType)})`,
    }),
    bytes: ({ code }, body, contentType, chosen) => ({
      type,
      expression: `new global::${rootNamespace}.Responses.BytesActionResult(${code}, ${body}, ${chosen ?? stringLiteral(contentType)})`,
    }),
    stream: ({ code }, write, contentType) => ({
      type,
      expression: `new global::${rootNamespace}.Streams.StreamActionResult(${code}, ${stringLiteral(contentType)}, ${write})`,
    }),
  };
  const respond = responseWriter(program, model, rootNamespace, headers, maker, shapes);

  /** The arms of the switch over an operation's result. `value` is a free name in the action. */
  return (
    operation: ServiceContract["operations"][number],
    value: string,
    context: string,
    namespace: string,
  ): string[] =>
    respond(operation, value, context).map(({ chosen, expression }) =>
      arm(namespace, operation, chosen, value, expression),
    );
}

/**
 * The attributes declaring the responses of an action. A range of statuses has none, as MVC names
 * only single statuses and the default.
 */
export function responseAttributes(
  model: ApiModel,
  rootNamespace: string,
  operation: ServiceContract["operations"][number],
): string[] {
  return documentedCases(model, rootNamespace, operation).flatMap(({ key, body }) => {
    if (key === "default") {
      const type = body ? `typeof(${body.type})` : "typeof(void)";
      return [`${mvc}.ProducesDefaultResponseTypeAttribute(${type})`];
    }
    if (!/^\d+$/.test(key)) return [];
    // Not the generic attribute, whose type argument cannot say that an item may be null.
    return [
      body
        ? `${mvc}.ProducesResponseTypeAttribute(typeof(${body.type}), ${key}, ${(body.contentTypes.length ? body.contentTypes : [body.contentType]).map(stringLiteral).join(", ")})`
        : `${mvc}.ProducesResponseTypeAttribute(${key})`,
    ];
  });
}
