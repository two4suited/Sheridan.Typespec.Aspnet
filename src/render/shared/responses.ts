// What each case of a result sends, whatever the style. A style supplies the result types.
import { isJson, isXml, type BodyShapes } from "./body-formats.js";
import type { Program } from "@typespec/compiler";
import { reportDiagnostic } from "../../lib.js";
import type { ApiModel, ParameterModel } from "../../model/types.js";
import { canEncode, encodedBody, isBytes, sentConverter, valueOptions } from "./encoded-bodies.js";
import type { HeaderWriter } from "./headers.js";
import { isReference } from "./references.js";
import type { ResultCase, ServiceContract } from "./services.js";
import { stringLiteral } from "./writer.js";

/** The result of one case: its type and the expression making it. */
export interface Result {
  type: string;
  expression: string;
}

/** The status of a case: `fixed` is undefined when the service chooses it. */
export interface Status {
  fixed: number | undefined;
  /** The expression giving the status. */
  code: string;
}

/** How a style makes each kind of response. */
export interface ResultMaker {
  empty(status: Status): Result;
  /**
   * `contentType` is the first sent that names no wildcard. `nullable` is true when the service
   * may give no body. `chosen` is a C# expression giving the content type that suits the request,
   * where the response may be sent as several (ADR 0164).
   */
  json(
    status: Status,
    type: string,
    body: string,
    contentType: string | undefined,
    nullable: boolean,
    chosen?: string,
  ): Result;
  text(status: Status, text: string, contentType: string, chosen?: string): Result;
  bytes(status: Status, body: string, contentType: string, chosen?: string): Result;
  file(status: Status, file: string, contentType: string, chosen?: string): Result;
  /** A stream, which `write` is a lambda of the response and the cancellation token writing. */
  stream(status: Status, write: string, contentType: string): Result;
}

type Operation = ServiceContract["operations"][number];

/** The content types a body may be sent as, none of them a wildcard. */
export const offeredTypes = (body: { contentTypes: string[] }): string[] => [
  ...new Set(body.contentTypes.filter((t) => !t.includes("*"))),
];

const isText = (type: string) => type.toLowerCase().startsWith("text/");

export function responseWriter(
  program: Program,
  model: ApiModel,
  rootNamespace: string,
  headers: HeaderWriter,
  maker: ResultMaker,
  shapes: BodyShapes,
) {
  const responses = `global::${rootNamespace}.Responses`;

  function respond(
    found: ResultCase,
    value: string,
    context: string,
    operation: Operation,
  ): Result | undefined {
    const { response, content } = found.found;
    const member = (name: string) => found.members.find((m) => m.name === name);
    const fixed = typeof response.status === "number" ? response.status : undefined;
    const status = { fixed, code: fixed === undefined ? `${value}.StatusCode` : String(fixed) };
    const body = content.body && member("Body");
    let result: Result;

    if (!body) {
      result = maker.empty(status);
    } else {
      const sent = content.body!.contentTypes;
      const contentType = sent.find((t) => !t.includes("*"));
      // Several types are answered with the one the request accepts.
      const offered = offeredTypes(content.body!);
      const chosen =
        offered.length > 1
          ? `${responses}.ResponseContent.Choose(${[context, ...offered.map(stringLiteral)].join(", ")})`
          : undefined;
      const sentBody = content.body!;
      // A nullable value type is a type of its own, which the result must name.
      const held =
        sentBody.kind === "single" && isReference(model, sentBody.type)
          ? body.type.replace(/\?$/, "")
          : body.type;
      const bare = body.type.replace(/\?$/, "");
      const read = `${value}.Body`;
      const bytes = sentBody.kind === "single" && isBytes(model, sentBody.type);
      const encoded = sentBody.kind === "single" ? sentBody.encoded : undefined;
      // One that cannot be generated was reported when the result was named.
      const encoding = encoded && canEncode(encoded) ? encoded.encoding : undefined;
      if (sentBody.kind === "stream") {
        const events = operation.operation.events;
        const write =
          sentBody.protocol === "sse"
            ? events && `global::${events.namespace}.${events.writer}.WriteAsync`
            : `global::${rootNamespace}.Streams.JsonLines.WriteAsync`;
        if (!write) return undefined;
        const options =
          sentBody.protocol === "sse"
            ? ""
            : `${valueOptions(model, rootNamespace, sentBody.element!, body.type, sentBody.encoded)}, `;
        result = maker.stream(
          status,
          `(response, token) => ${write}(response, ${read}, ${options}token)`,
          contentType ?? (sentBody.protocol === "sse" ? "text/event-stream" : "application/jsonl"),
        );
      } else if (sentBody.kind === "file") {
        const fallback = sentBody.isText ? "text/plain" : "application/octet-stream";
        // Contents that share a case may name types of their own.
        const types = response.contents.flatMap((c) =>
          c.body?.kind === "file" ? c.body.contentTypes : [],
        );
        const named = types.includes("*/*") ? [] : [...new Set(types)];
        const held = [context, read, ...named.map(stringLiteral)].join(", ");
        result = maker.file(
          status,
          `${responses}.DownloadHttpResult.Held(${held})`,
          contentType ?? fallback,
          chosen,
        );
      } else if (sent.every(isJson)) {
        const nullable = body.type.endsWith("?");
        const wrapper = encodedBody(model, rootNamespace, sentBody, body.type);
        if (!wrapper || sentBody.kind !== "single") {
          result = maker.json(status, held, read, contentType, nullable, chosen);
        } else {
          // A value type that only may be left out is taken out of its `?`.
          const { type } = sentBody;
          const unwrap = nullable && type.kind !== "nullable" && !isReference(model, type);
          const made = `new ${wrapper}(${read}${unwrap ? ".Value" : ""})`;
          // In parentheses, as a style may test the expression for null.
          const sentAs = nullable ? `(${read} is null ? null : ${made})` : made;
          result = maker.json(status, wrapper, sentAs, contentType, nullable, chosen);
        }
      } else if (sentBody.kind === "single" && sent.every(isXml) && bare !== "string" && !bytes) {
        // The value is written as JSON and then as the XML its shape describes.
        const shape = shapes.of(sentBody.type, sent);
        if ("problem" in shape) {
          reportDiagnostic(program, {
            code: "unsupported-type",
            format: { kind: shape.problem },
            target: operation.operation.operation.source,
          });
          return undefined;
        }
        const converter = sentConverter(
          model,
          rootNamespace,
          sentBody.type,
          body.type,
          sentBody.encoded,
        );
        const settings = converter
          ? `, global::${rootNamespace}.Serialization.AdditionalJson.With<${converter}>.Options`
          : "";
        const written = `global::${rootNamespace}.Requests.BodyFormats.WriteXml(${read}, typeof(${held}), ${shape.shape}${settings})`;
        result = maker.text(status, written, contentType ?? "application/xml", chosen);
      } else if (
        !sent.some(isJson) &&
        // Encoded bytes are text, where other bytes are sent as they are.
        (bare === "string" || ((bare !== "byte[]" || encoding) && sent.every(isText)))
      ) {
        // Numbers, dates and the like are written as plain text too.
        const text =
          bare === "string" || sentBody.kind !== "single"
            ? read
            : headers(
                {
                  type: sentBody.type,
                  encoding,
                  wireName: "body",
                  source: operation.operation.operation.source,
                },
                read,
                body.type,
              );
        if (text === undefined) return undefined;
        result = maker.text(status, text, contentType ?? "text/plain", chosen);
      } else if (bare === "byte[]" && !sent.some(isJson) && (bytes || !sent.some(isXml))) {
        result = maker.bytes(status, read, contentType ?? "application/octet-stream", chosen);
      } else {
        reportDiagnostic(program, {
          code: "unsupported-type",
          format: { kind: `response body sent as ${sent.join(", ")}` },
          target: operation.operation.operation.source,
        });
        return undefined;
      }
    }

    let { expression } = result;
    content.headers.forEach((header: ParameterModel, index) => {
      const name = found.found.headers[index];
      const text = headers(header, `${value}.${name}`, member(name)!.type);
      if (text === undefined) return;
      expression = `${responses}.ResponseHeaders.With(${expression}, ${context}, ${stringLiteral(header.wireName)}, ${text})`;
    });
    return { type: result.type, expression };
  }

  /** Every case of an operation that can be answered. */
  return (operation: Operation, value: string, context: string) =>
    operation.cases.flatMap((chosen) => {
      const made = respond(chosen, value, context, operation);
      return made ? [{ chosen, ...made }] : [];
    });
}

/** The arm of the switch over a service's result that answers one case. */
export function arm(
  namespace: string,
  operation: Operation,
  chosen: ResultCase,
  value: string,
  expression: string,
): string {
  const held = `global::${namespace}.${operation.operation.result.name}.${chosen.found.name}`;
  const used = expression.includes(`${value}.`);
  return `${held}${used ? ` ${value}` : ""} => ${expression}`;
}

/** How a document keys a status, or undefined when it cannot. */
export const statusKey = (status: Operation["cases"][number]["found"]["response"]["status"]) => {
  if (status === "default") return "default";
  if (typeof status === "number") return String(status);
  return status.start % 100 === 0 && status.end === status.start + 99
    ? `${status.start / 100}XX`
    : undefined;
};

/** What a document says of one response, whatever the style. */
export interface DocumentedCase {
  /** Such as "200", "4XX" or "default". */
  key: string;
  found: ResultCase;
  /** The C# type of the body, without the `?` of a reference, and the content type sent. */
  body?: { type: string; contentType: string; contentTypes: string[] };
}

/** The C# type of a case's body, which `typeof` can name. */
function bodyType(model: ApiModel, rootNamespace: string, chosen: ResultCase): string | undefined {
  const { content } = chosen.found;
  const body = content.body && chosen.members.find((m) => m.name === "Body");
  if (!body) return undefined;
  // A document describes the bytes of a file, not the type holding them.
  if (content.body!.kind === "file") return "global::System.IO.Stream";
  if (content.body!.kind === "stream") return "global::System.String";
  // The values of an encoded body are described by the type that holds them.
  const wrapper = encodedBody(model, rootNamespace, content.body!, body.type);
  if (wrapper) return wrapper;
  const reference = content.body!.kind === "single" && isReference(model, content.body!.type);
  // `typeof` cannot name a nullable reference type.
  return reference ? body.type.replace(/\?$/, "") : body.type;
}

/** The types of the other bodies a status of an operation may have, beside `first`. */
export function otherBodies(
  model: ApiModel,
  rootNamespace: string,
  operation: Operation,
  key: string,
  first: string,
): string[] {
  const types = operation.cases
    .filter((chosen) => statusKey(chosen.found.response.status) === key)
    .flatMap((chosen) => bodyType(model, rootNamespace, chosen) ?? []);
  return [...new Set(types)].filter((type) => type !== first);
}

/**
 * The first case of each status that can be named in a document, which has one response for each
 * status.
 */
export function documentedCases(
  model: ApiModel,
  rootNamespace: string,
  operation: Operation,
): DocumentedCase[] {
  const found = new Map<string, DocumentedCase>();
  for (const chosen of operation.cases) {
    const { response, content } = chosen.found;
    const key = statusKey(response.status);
    if (!key || found.has(key)) continue;
    const type = bodyType(model, rootNamespace, chosen);
    found.set(key, {
      key,
      found: chosen,
      ...(type && {
        body: {
          type,
          contentType:
            content.body!.contentTypes.find((t) => !t.includes("*")) ??
            (content.body!.kind === "file" ? "application/octet-stream" : "application/json"),
          // Every type the response may be sent as (ADR 0164).
          contentTypes: offeredTypes(content.body!),
        },
      }),
    });
  }
  return [...found.values()];
}
