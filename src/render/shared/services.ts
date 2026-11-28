import type { Program, Type } from "@typespec/compiler";
import { reportDiagnostic } from "../../lib.js";
import type { ApiModel, BodyModel, TypeRef } from "../../model/types.js";
import type { Names } from "../../naming/names.js";
import type { OperationName, ServiceName } from "../../naming/services.js";
import type { ResolvedOptions } from "../../options.js";
import type { RenderedFile } from "./models.js";
import { mapScalar, systemTypes } from "./scalars.js";
import { csharpFile, docComment, stringLiteral } from "./writer.js";

const task = "global::System.Threading.Tasks.Task";
const cancellationType = "global::System.Threading.CancellationToken";
const streaming = ["text/event-stream", "application/jsonl", "application/x-ndjson"];

/** Renders an interface for every group of operations, and a result union for every operation. */
export function renderServices(
  program: Program,
  model: ApiModel,
  names: Names,
  options: Pick<ResolvedOptions, "collectionType">,
): RenderedFile[] {
  function refuse(what: string, target: Type): undefined {
    reportDiagnostic(program, { code: "unsupported-type", format: { kind: what }, target });
    return undefined;
  }

  /** The C# type of a value in a signature or a result. */
  function typeOf(ref: TypeRef, target: Type): string | undefined {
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
        const inner = typeOf(ref.type, target);
        return inner && nullable(inner);
      }
      case "array": {
        const item = typeOf(ref.element, target);
        if (!item) return undefined;
        return options.collectionType === "enumerable"
          ? `global::System.Collections.Generic.IEnumerable<${item}>`
          : `${item}[]`;
      }
      case "record": {
        const value = typeOf(ref.value, target);
        return value && `global::System.Collections.Generic.Dictionary<string, ${value}>`;
      }
      default:
        return refuse(ref.kind, target);
    }
  }

  function bodyType(body: BodyModel, target: Type): string | undefined {
    if (body.contentTypes.some((type) => streaming.includes(type))) {
      return refuse("streaming body", target);
    }
    return body.kind === "single" ? typeOf(body.type, target) : refuse(`${body.kind} body`, target);
  }

  function resultFile(service: ServiceName, operation: OperationName): RenderedFile {
    const union = operation.result.name;
    const cases = operation.cases.map((found) => {
      const target = operation.operation.source;
      const { status } = found.response;
      const members: { type: string; name: string; optional?: boolean; doc?: string }[] = [];
      // A range or default response leaves the status to the service.
      if (typeof status !== "number") members.push({ type: "int", name: "StatusCode" });
      if (found.content.body) {
        const type = bodyType(found.content.body, target);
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
        });
      });
      // Optional values come last, so that they can be left out.
      members.sort((a, b) => Number(a.optional ?? false) - Number(b.optional ?? false));
      const list = members
        .map((m) => `${m.type} ${m.name}${m.optional ? " = null" : ""}`)
        .join(", ");
      return [
        ...docComment(found.response.doc, "    "),
        ...paramComments(members),
        `    public sealed record ${found.name}${list ? `(${list})` : ""};`,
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

  function method(operation: OperationName): string {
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
      const type = bodyType(source.body, source.source) ?? "object";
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

  return names.services.flatMap((service) => {
    const lines = [
      ...docComment(service.group.doc),
      ...(service.group.deprecated
        ? [`[global::System.Obsolete(${stringLiteral(service.group.deprecated)})]`]
        : []),
      `public interface ${service.name}`,
      "{",
      service.operations.map(method).join("\n\n"),
      "}",
    ];
    return [
      { path: service.file, content: csharpFile(service.namespace, lines.join("\n")) },
      ...service.operations.map((operation) => resultFile(service, operation)),
    ];
  });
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
