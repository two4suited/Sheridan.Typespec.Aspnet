// The name, summary and OpenAPI metadata of each operation, whatever the style.
import type { ApiModel, BodyEncodingModel, EncodingModel } from "../../model/types.js";
import type { ServiceContract, TypeText } from "./services.js";
import type { Binding } from "./binding.js";
import { stringLiteral } from "./writer.js";
import { isJson } from "./body-formats.js";
import { encodedBody, eventData, isRawBytes } from "./encoded-bodies.js";
import { isReference } from "./references.js";
import { documentedCases, otherBodies, statusKey } from "./responses.js";

/** `typeof` cannot name a nullable reference type. */
const typeOf = (type: string, reference: boolean) =>
  `typeof(${reference ? type.replace(/\?$/, "") : type})`;

/** What is said of one operation. */
export interface Documentation {
  name: string;
  summary?: string;
  description?: string;
  /** Metadata declaring responses, which MVC reads from attributes instead. */
  produces: string[];
  /** The `DocumentedOperation` read by the generated transformer, when OpenAPI is on. */
  operation?: string;
}

/** The JSON of large numbers, held as text, or a list of them. */
const numbers = (value: unknown): string =>
  Array.isArray(value) ? `[${value.map(numbers).join(",")}]` : String(value);

/** The wire types that a document has a format of their own for. */
const wireFormats: Record<string, string> = {
  ...Object.fromEntries(
    ["int8", "int16", "int32", "int64", "uint8", "uint16", "uint32", "uint64"].map((n) => [n, n]),
  ),
  float32: "float",
  float64: "double",
};

/**
 * The type and format a document gives a value sent with an encoding that its C# type does not
 * show, as "type format", or undefined where the type says it.
 */
function encoded(encoding: EncodingModel | undefined): string | undefined {
  if (!encoding) return undefined;
  const { name, wireType } = encoding;
  if (name === "rfc7231") return "string http-date";
  if (name === "unixTimestamp") return "integer unixtime";
  if (name !== "seconds" && name !== "milliseconds") return undefined;
  const whole = /int/.test(wireType);
  // As @typespec/openapi3 does, a wire type such as `integer` is described by the encoding.
  return `${whole ? "integer" : "number"} ${wireFormats[wireType] ?? name}`;
}

/** The type and format of a value that is sent as encoded text. */
function textFormat(body: BodyEncodingModel | undefined): string | undefined {
  if (!body) return undefined;
  const { name } = body.encoding;
  if (name === "base64") return "string byte";
  if (name === "base64url") return "string base64url";
  return encoded(body.encoding);
}

/** The name of the OpenAPI document of a version, which is part of its address. */
export const documentName = (value: string) => value.toLowerCase().replace(/[^a-z0-9._-]/g, "-");

export function documentationWriter(
  model: ApiModel,
  rootNamespace: string,
  typeText: TypeText,
  openapi: boolean,
  /** MVC lists more content types for a body than the action takes. */
  controllers = false,
) {
  const documentation = `global::${rootNamespace}.Documentation`;
  const names = new Set<string>();
  const anonymous = new Set(
    model.services
      .flatMap(({ authSchemes }) => authSchemes)
      .filter(({ type }) => type === "noAuth")
      .map(({ id }) => id),
  );

  return function describe(
    group: string,
    contract: ServiceContract["operations"][number],
    binding: Binding,
    /** True when a content type tells this operation from others of its route. */
    sharesBody = false,
  ): Documentation {
    const operation = contract.operation.operation;
    const wanted = group ? `${group}_${operation.name}` : operation.name;
    // Endpoint names are unique in an application. Each version has a document of its own, which
    // names the operation without its version.
    const { version } = operation;
    const prefix = version ? `${version.value}_` : "";
    let id = wanted;
    for (let number = 2; names.has(`${prefix}${id}`.toLowerCase()); number++) {
      id = `${wanted}${number}`;
    }
    const name = `${prefix}${id}`;
    names.add(name.toLowerCase());
    const result: Documentation = {
      name,
      summary: operation.summary,
      description: operation.doc,
      produces: [],
    };
    if (!openapi) return result;

    const array = (type: string, items: string[]) =>
      `new ${documentation}.${type}[] { ${items.join(", ")} }`;
    const cases = documentedCases(model, rootNamespace, contract);
    const responses = cases.map(({ key, found, body }) => {
      const { response } = found.found;
      const others = body
        ? otherBodies(model, rootNamespace, contract, key, body.type).map(
            (type) => `typeof(${type})`,
          )
        : [];
      // A document has one response for a status, so it holds the headers of every outcome.
      const outcomes = contract.cases.filter(
        (chosen) => statusKey(chosen.found.response.status) === key,
      );
      const declared = outcomes.flatMap((chosen) =>
        chosen.found.content.headers.map((header, index) => ({ chosen, header, index })),
      );
      const headers = declared
        .filter(
          ({ header }, at) =>
            declared.findIndex((other) => other.header.wireName === header.wireName) === at,
        )
        .map(({ chosen, header, index }) => {
          const name = chosen.found.headers[index];
          const member = chosen.members.find((m) => m.name === name)!;
          const held = isReference(model, header.type);
          const always =
            !header.optional &&
            outcomes.every((outcome) =>
              outcome.found.content.headers.some((h) => h.wireName === header.wireName),
            );
          const written = encoded(header.encoding);
          const more = written ? `, Encoded: ${stringLiteral(written)}` : "";
          return `new ${documentation}.DocumentedHeader(${stringLiteral(header.wireName)}, ${typeOf(member.type.replace(/\?$/, ""), held)}, ${always}${more})`;
        });
      // The events of server-sent events, which the document describes in an `itemSchema` (ADR 0179).
      const sent = found.found.content.body;
      const names = contract.operation.events;
      const events =
        sent?.kind === "stream" && sent.events && names
          ? sent.events.map((event, index) => {
              const record = `global::${names.namespace}.${names.type.name}.${names.members[index]}`;
              const name = event.name ? stringLiteral(event.name) : "null";
              const text =
                event.terminal && !event.name && event.text !== undefined
                  ? stringLiteral(event.text)
                  : "null";
              const data = eventData(model, rootNamespace, event, operation.source, typeText);
              const more = data ? [`Data: typeof(${data})`] : [];
              // Text is described by the type of the value, which does not say how it is encoded.
              const written = isJson(event.contentType) ? undefined : textFormat(event.encoded);
              if (written) more.push(`Encoded: ${stringLiteral(written)}`);
              // Neither a `typeof` of a reference nor the schema of a value says it may be null.
              if (event.type?.kind === "nullable") {
                more.push("Nullable: true");
              }

              return `new ${documentation}.DocumentedEvent(${[name, `typeof(${record})`, stringLiteral(event.contentType), text, ...more].join(", ")})`;
            })
          : [];
      const parts = [
        stringLiteral(key),
        ...(events.length ? [`Events: ${array("DocumentedEvent", events)}`] : []),
        ...(body
          ? [
              `Body: typeof(${body.type})`,
              `ContentType: ${stringLiteral(body.contentType)}`,
              ...(body.contentTypes.length > 1
                ? [
                    `ContentTypes: new string[] { ${body.contentTypes.map(stringLiteral).join(", ")} }`,
                  ]
                : []),
            ]
          : []),
        ...(headers.length ? [`Headers: ${array("DocumentedHeader", headers)}`] : []),
        // ASP.NET Core reads each body of a status from what a handler returns, but not from the
        // attributes of an action.
        ...(controllers && others.length
          ? [`OtherBodies: new global::System.Type[] { ${others.join(", ")} }`]
          : []),
      ];
      // A response without a body is added by the transformer, as `void` has no schema.
      if (typeof response.status === "number" && body) {
        const types = `new string[] { ${(body.contentTypes.length > 1 ? body.contentTypes : [body.contentType]).map(stringLiteral).join(", ")} }`;
        result.produces.push(
          `new global::Microsoft.AspNetCore.Http.ProducesResponseTypeMetadata(${response.status}, typeof(${body.type}), ${types})`,
        );
      }
      return `new ${documentation}.DocumentedResponse(${parts.join(", ")})`;
    });

    // Inputs the handler declares as text, or not at all.
    const parameters = operation.parameters.flatMap((input, index) => {
      const given = contract.parameters[index];
      // OpenAPI says which content types a body takes with the body.
      if (binding.converted && input.wireName.toLowerCase() === "content-type") return [];
      const declared = binding.parameters.find((p) => p.name === given.name);
      const plain = given.type.replace(/\?$/, "");
      const shown = declared?.type.replace(/\?$/, "") === plain;
      const required = !input.optional && input.default === undefined;
      // MVC does not say that a value read by a binder must be sent.
      const unsaid = controllers && required && input.in !== "path";
      const written = encoded(input.encoding);
      const fallback = input.default;
      // OpenAPI writes the prefix of a label or matrix itself, and says how a list is joined.
      const delimited =
        input.in === "query" && !input.explode
          ? {
              "ArrayEncoding.spaceDelimited": "spaceDelimited",
              "ArrayEncoding.pipeDelimited": "pipeDelimited",
            }[input.encoding?.name ?? ""]
          : undefined;
      // A record or model is written as pairs, which its style and explode say how.
      let inner = input.type;
      while (inner.kind === "nullable") inner = inner.type;
      const object =
        inner.kind === "record" ||
        (inner.kind === "named" && model.types.get(inner.id)?.kind === "model");
      const prefixed = input.in === "path" && (input.style === "label" || input.style === "matrix");
      // OpenAPI 3 has no style "path": such a value is written as a simple one.
      const style =
        delimited ??
        (prefixed ? input.style : object ? (input.in === "query" ? "form" : "simple") : undefined);
      const styled = style !== undefined;
      const said = shown && !declared?.attributes?.length && !unsaid && !styled;
      if (said && !written && fallback === undefined) return [];
      const reference = isReference(model, input.type);
      const parts = [
        stringLiteral(input.wireName),
        stringLiteral(input.in),
        ...(shown ? [] : [`Type: ${typeOf(plain, reference)}`]),
        ...(input.optional || input.default !== undefined ? [] : ["Required: true"]),
        ...(written ? [`Encoded: ${stringLiteral(written)}`] : []),
        ...(styled ? [`Style: ${stringLiteral(style)}`, `Explode: ${input.explode}`] : []),
        ...(fallback === undefined
          ? []
          : [
              `Default: ${stringLiteral(
                input.largeDefault ? numbers(fallback) : JSON.stringify(fallback),
              )}`,
            ]),
        ...(binding.checks.get(index)?.length
          ? [
              `Constraints: new global::System.ComponentModel.DataAnnotations.ValidationAttribute[] { ${binding.checks.get(index)!.join(", ")} }`,
            ]
          : []),
      ];
      return [`new ${documentation}.DocumentedParameter(${parts.join(", ")})`];
    });

    const body = operation.body;
    let byHand: string | undefined;
    if (body && !binding.parameters.some((p) => p.source === "body")) {
      const declared = contract.parameters[operation.parameters.length].type;
      // A file, and an encoded value, are described by the type that holds them.
      const held =
        body.kind === "file" ||
        body.kind === "stream" ||
        encodedBody(model, rootNamespace, body, declared)
          ? binding.bodyType
          : typeOf(declared.replace(/\?$/, ""), true);
      byHand = `new ${documentation}.DocumentedResponse("body", ${held}, ${stringLiteral(body.contentTypes[0])})`;
    }
    // ASP.NET Core says a body it reads is "application/json", or for a controller also others.
    const listed = controllers || body?.contentTypes.join() !== "application/json";
    // Operations sharing a route have one entry, which lists what any of them takes.
    const types =
      body && !byHand && listed && !(controllers && sharesBody) ? body.contentTypes : [];
    // Each way to sign in lists the schemes it needs. One that needs none lets anyone call.
    const security = contract.operation.operation.auth.map((option) => {
      const schemes = option.requirements
        .filter(({ scheme }) => !anonymous.has(scheme))
        .map(({ scheme, scopes }) => {
          const list = scopes.map(stringLiteral).join(", ");
          return `new ${documentation}.DocumentedScheme(${stringLiteral(scheme)}, new string[] { ${list} })`;
        });
      return `new ${documentation}.DocumentedScheme[] { ${schemes.join(", ")} }`;
    });
    // The bodies of bytes sent as text, which the document would otherwise call Base64.
    const isText = (types: string[]) => types.some((type) => type.startsWith("text/"));
    const raw = [
      ...(body && isRawBytes(model, body) && isText(body.contentTypes) ? ["request"] : []),
      ...cases.flatMap(({ key, found }) => {
        const sent = found.found.content.body;
        return sent &&
          isRawBytes(model, sent) &&
          sent.kind === "single" &&
          isText(sent.contentTypes)
          ? [key]
          : [];
      }),
    ];
    const parts = [
      array("DocumentedResponse", responses),
      ...(security.length
        ? [`Security: new ${documentation}.DocumentedScheme[][] { ${security.join(", ")} }`]
        : []),
      ...(operation.operationId || version
        ? [`Id: ${stringLiteral(operation.operationId ?? id)}`]
        : []),
      ...(types.length ? [`SentAs: new string[] { ${types.map(stringLiteral).join(", ")} }`] : []),
      ...(parameters.length ? [`Parameters: ${array("DocumentedParameter", parameters)}`] : []),
      ...(byHand ? [`Request: ${byHand}`] : []),
      ...(operation.deprecated ? ["Deprecated: true"] : []),
      ...(operation.externalDocs
        ? [
            `ExternalDocs: new string[] { ${[operation.externalDocs.url, ...(operation.externalDocs.description ? [operation.externalDocs.description] : [])].map(stringLiteral).join(", ")} }`,
          ]
        : []),
      ...(operation.extensions
        ? [
            `Extensions: new string[] { ${operation.extensions.flatMap(({ name, json }) => [name, json].map(stringLiteral)).join(", ")} }`,
          ]
        : []),
      ...(raw.length ? [`RawText: new string[] { ${raw.map(stringLiteral).join(", ")} }`] : []),
    ];
    result.operation = `new ${documentation}.DocumentedOperation(${parts.join(", ")})`;
    return result;
  };
}
