import type { Program, Type } from "@typespec/compiler";
import { printMembers } from "./print-members.js";
import { reportDiagnostic } from "../../lib.js";
import type { ApiModel, BodyEncodingModel, BodyModel, TypeRef } from "../../model/types.js";
import type { Names } from "../../naming/names.js";
import type { CaseName, OperationName, ServiceName } from "../../naming/services.js";
import type { ResolvedOptions } from "../../options.js";
import { canEncode } from "./encoded-bodies.js";
import type { RenderedFile } from "./models.js";
import { renderParts } from "./multipart.js";
import { renderEvents } from "./streams.js";
import { mapScalar, systemTypes } from "./scalars.js";
import { csharpFile, docComment, stringLiteral } from "./writer.js";

const task = "global::System.Threading.Tasks.Task";
const cancellationType = "global::System.Threading.CancellationToken";
const streaming = ["text/event-stream", "application/jsonl", "application/x-ndjson"];

/** A value of a signature or a result, with the C# type written for it. */
export interface TypedMember {
  type: string;
  name: string;
}

export interface ResultCase {
  found: CaseName;
  /** In the order of the record's parameters. */
  members: (TypedMember & { optional?: boolean; doc?: string; secret?: boolean })[];
}

/** What a stub needs to implement an interface. */
export interface ServiceContract {
  service: ServiceName;
  operations: { operation: OperationName; parameters: TypedMember[]; cases: ResultCase[] }[];
}

/** The C# type of a value in a signature or a result. Arrays can be forced for union cases. */
export type TypeText = (ref: TypeRef, target: Type, arrays?: boolean) => string | undefined;

/** Renders an interface for every group of operations, and a result union for every operation. */
export function renderServices(
  program: Program,
  model: ApiModel,
  names: Names,
  options: Pick<ResolvedOptions, "collectionType" | "rootNamespace">,
): { files: RenderedFile[]; contracts: ServiceContract[]; typeOf: TypeText } {
  function refuse(what: string, target: Type): undefined {
    reportDiagnostic(program, { code: "unsupported-type", format: { kind: what }, target });
    return undefined;
  }

  function typeOf(ref: TypeRef, target: Type, arrays = false): string | undefined {
    switch (ref.kind) {
      case "scalar": {
        const mapped = mapScalar(ref.name)?.type;
        if (!mapped) return refuse(ref.name, target);
        return systemTypes.has(mapped) ? `global::System.${mapped}` : mapped;
      }
      case "named": {
        const type = model.types.get(ref.id)!;
        if (type.kind === "scalar") {
          return type.builtin
            ? typeOf({ kind: "scalar", name: type.builtin }, target)
            : refuse(`scalar "${type.name}" that derives from no built-in`, target);
        }
        const name = names.types.get(ref.id)!;
        return `global::${name.namespace}.${name.name}`;
      }
      case "enumMember": {
        const name = names.types.get(ref.enum)!;
        return `global::${name.namespace}.${name.name}`;
      }
      case "literal": {
        if (typeof ref.value === "string") return "string";
        if (typeof ref.value === "boolean") return "bool";
        return ref.text !== undefined || Number.isInteger(ref.value) ? "long" : "double";
      }
      case "unknown":
        return "global::System.Text.Json.JsonElement";
      case "nullable": {
        const inner = typeOf(ref.type, target, arrays);
        return inner && nullable(inner);
      }
      case "array": {
        const item = typeOf(ref.element, target, arrays);
        if (!item) return undefined;
        return options.collectionType === "enumerable" && !arrays
          ? `global::System.Collections.Generic.IEnumerable<${item}>`
          : `${item}[]`;
      }
      case "record": {
        const value = typeOf(ref.value, target, arrays);
        return value && `global::System.Collections.Generic.Dictionary<string, ${value}>`;
      }
      default:
        return refuse(ref.kind, target);
    }
  }

  /** Warns of an encoding that cannot be generated, whose values are sent without it. */
  function checkEncoding(encoded: BodyEncodingModel | undefined) {
    if (!encoded || canEncode(encoded)) return;
    const { scalar, encoding } = encoded;
    const what = [scalar, "as", encoding.name, encoding.wireType].filter(Boolean).join(" ");
    reportDiagnostic(program, {
      code: "body-encoding-not-applied",
      format: { what },
      target: encoded.source,
    });
  }

  function bodyType(
    body: BodyModel,
    target: Type,
    held?: { service: ServiceName; operation: OperationName },
  ): string | undefined {
    if (body.kind === "file") return `global::${options.rootNamespace}.FileContent`;
    // The parts of a request are a record of their own (ADR 0176).
    if (body.kind === "multipart" && held?.operation.parts) {
      for (const part of body.parts) {
        if (part.body.kind === "single") checkEncoding(part.body.encoded);
      }
      return `global::${held.service.namespace}.${held.operation.parts.type.name}`;
    }
    if (body.kind === "single" && body.contentTypes.some((type) => streaming.includes(type))) {
      return refuse("streaming body", target);
    }
    if (body.kind === "stream") {
      // A stream is a sequence the service gives or is given, one value after another (ADR 0177).
      const sequence = "global::System.Collections.Generic.IAsyncEnumerable";
      checkEncoding(body.encoded);
      for (const event of body.events ?? []) checkEncoding(event.encoded);
      if (body.protocol === "sse") {
        return held?.operation.events
          ? `${sequence}<global::${held.service.namespace}.${held.operation.events.type.name}>`
          : refuse("stream of events", target);
      }
      const item = body.element ? typeOf(body.element, target) : undefined;
      return item && `${sequence}<${item}>`;
    }
    if (body.kind !== "single") return refuse(`${body.kind} body`, target);
    checkEncoding(body.encoded);
    return typeOf(body.type, target);
  }

  function resultCases(operation: OperationName, service: ServiceName): ResultCase[] {
    return operation.cases.map((found) => {
      const target = operation.operation.source;
      const { status } = found.response;
      const members: {
        type: string;
        name: string;
        optional?: boolean;
        doc?: string;
        secret?: boolean;
      }[] = [];
      // A range or default response leaves the status to the service.
      if (typeof status !== "number") members.push({ type: "int", name: "StatusCode" });
      if (found.content.body) {
        const type = bodyType(found.content.body, target, { service, operation });
        const { bodyOptional: optional, bodyDoc: doc } = found.content;
        if (type)
          members.push({ type: optional ? nullable(type) : type, name: "Body", optional, doc });
      }
      found.content.headers.forEach((header, index) => {
        const type = typeOf(header.type, header.source);
        if (!type) return;
        members.push({
          type: header.optional ? nullable(type) : type,
          name: found.headers[index],
          optional: header.optional,
          doc: header.doc,
          secret: header.secret,
        });
      });
      // Optional values come last, so that they can be left out.
      members.sort((a, b) => Number(a.optional ?? false) - Number(b.optional ?? false));
      return { found, members };
    });
  }

  function resultFile(
    service: ServiceName,
    operation: OperationName,
    found: ResultCase[],
  ): RenderedFile {
    const union = operation.result.name;
    const cases = found.map(({ found, members }) => {
      const list = members
        .map((m) => `${m.type} ${m.name}${m.optional ? " = null" : ""}`)
        .join(", ");
      return [
        ...docComment(found.response.doc, "    "),
        ...paramComments(members),
        // A record prints every value, so one with a secret says itself what it prints.
        ...(members.some(({ secret }) => secret)
          ? [
              `    public sealed record ${found.name}(${list})`,
              "    {",
              ...printMembers(members, false, false).map((line) =>
                line.startsWith("#") || !line ? line : `    ${line}`,
              ),
              "    }",
            ]
          : [`    public sealed record ${found.name}${list ? `(${list})` : ""};`]),
      ].join("\n");
    });
    const lines = [
      `/// <summary>The outcomes of <c>${service.name}.${operation.method.replace(/^@/, "")}</c>.</summary>`,
      `public union ${union}(${operation.cases.map((c) => `${union}.${c.name}`).join(", ")})`,
      "{",
      cases.join("\n\n"),
      "}",
    ];
    return {
      path: operation.result.file,
      content: csharpFile(service.namespace, lines.join("\n")),
    };
  }

  function signature(operation: OperationName, service: ServiceName) {
    const source = operation.operation;
    const parameters = source.parameters.map((input, index) => {
      const type = typeOf(input.type, input.source) ?? "object";
      // A value the spec gives a default is always supplied.
      const optional = input.optional && input.default === undefined;
      return {
        type: optional ? nullable(type) : type,
        name: operation.parameters[index],
        doc: input.doc,
      };
    });
    if (source.body) {
      const type = bodyType(source.body, source.source, { service, operation }) ?? "object";
      parameters.push({
        type: source.body.optional ? nullable(type) : type,
        name: operation.body!,
        doc: source.body.doc,
      });
    }
    parameters.push({
      type: cancellationType,
      name: operation.cancellation,
      doc: undefined,
    });
    return parameters;
  }

  function method(operation: OperationName, parameters: ReturnType<typeof signature>): string {
    const source = operation.operation;
    return [
      ...docComment(source.doc, "    "),
      ...paramComments(parameters),
      ...(source.deprecated
        ? [`    [global::System.Obsolete(${stringLiteral(source.deprecated)})]`]
        : []),
      `    ${task}<${operation.result.name}> ${operation.method}(`,
      parameters.map((p) => `        ${p.type} ${p.name}`).join(",\n") + ");",
    ].join("\n");
  }

  const contracts = names.services.map((service) => ({
    service,
    operations: service.operations.map((operation) => ({
      operation,
      parameters: signature(operation, service),
      cases: resultCases(operation, service),
    })),
  }));
  const files = contracts.flatMap(({ service, operations }) => {
    const lines = [
      // A handler has the documentation of its operation, on its method.
      ...(service.handler ? [] : docComment(service.group.doc)),
      ...(service.group.deprecated
        ? [`[global::System.Obsolete(${stringLiteral(service.group.deprecated)})]`]
        : []),
      `public interface ${service.name}`,
      "{",
      operations.map((o) => method(o.operation, o.parameters)).join("\n\n"),
      "}",
    ];
    return [
      { path: service.file, content: csharpFile(service.namespace, lines.join("\n")) },
      ...operations.map((o) => resultFile(service, o.operation, o.cases)),
      ...operations.flatMap((o) => {
        const events = renderEvents(
          program,
          model,
          options.rootNamespace,
          service,
          o.operation,
          typeOf,
        );
        return events ? [events] : [];
      }),
      ...operations.flatMap((o) => {
        const parts = renderParts(
          program,
          model,
          options.rootNamespace,
          service,
          o.operation,
          typeOf,
        );
        return parts ? [parts] : [];
      }),
    ];
  });
  return { files, contracts, typeOf };
}

/**
 * XML documentation of parameters. C# warns unless either all of them or none are described, so
 * one description brings an entry for each.
 */
function paramComments(parameters: { name: string; doc?: string }[]): string[] {
  if (parameters.every((parameter) => !parameter.doc)) return [];
  return parameters.map(({ name, doc }) => {
    const text = docComment(doc, "    ")
      .slice(1, -1)
      .map((line) => line.replace(/^\s*\/\/\/ ?/, ""))
      .join(" ");
    return `    /// <param name="${name.replace(/^@/, "")}">${text}</param>`;
  });
}

function nullable(type: string): string {
  return type.endsWith("?") ? type : `${type}?`;
}
