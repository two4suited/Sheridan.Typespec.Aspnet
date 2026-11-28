// The first implementation of each service, written to the host project once (ADR 0033).
import type { ApiModel, ParameterModel } from "../../model/types.js";
import type { Names } from "../../naming/names.js";
import type { ProjectFile } from "../../scaffold/projects.js";
import { sampleWriter } from "./samples.js";
import type { ResultCase, ServiceContract, TypeText } from "./services.js";
import { docComment } from "./writer.js";

const task = "global::System.Threading.Tasks.Task";
const notImplemented = "throw new global::System.NotImplementedException();";

/** The case a mock returns: the first success, or a default response when nothing else can be. */
function success(cases: ResultCase[]): { chosen: ResultCase; status: number } | undefined {
  for (const chosen of cases) {
    const { status } = chosen.found.response;
    const from = typeof status === "number" ? status : status === "default" ? 0 : status.start;
    if (from >= 200 && from < 300) return { chosen, status: from };
  }
  const fallback = cases.find(
    ({ found }) => found.response.status === "default" && !found.response.isError,
  );
  return fallback && { chosen: fallback, status: 200 };
}

/**
 * Renders a class implementing each service, as files of the host project. Each method reports
 * that it is not implemented or, with `mocks`, returns sample data.
 */
export function renderStubs(
  model: ApiModel,
  names: Names,
  contracts: ServiceContract[],
  typeOf: TypeText,
  options: { host: string; mocks: boolean },
): ProjectFile[] {
  const samples = sampleWriter(model, names, typeOf);
  const deprecated =
    contracts.some(({ service, operations }) =>
      [service.group, ...operations.map((o) => o.operation.operation)].some((o) => o.deprecated),
    ) ||
    [...model.types.values()].some(
      (type) =>
        type.deprecated ||
        (type.kind === "model" && type.properties.some((property) => property.deprecated)),
    );

  function mock(result: string, entry: ServiceContract["operations"][number]) {
    const found = success(entry.cases);
    if (!found) return undefined;
    const { chosen, status } = found;
    const { content, headers } = chosen.found;
    const { operation } = entry.operation;
    const target = operation.source;
    // An example is of the whole response: either the body, or an object holding it and headers.
    const example = operation.example;
    const given = new Map(example?.kind === "object" ? example.properties : []);
    const body = content.body?.kind === "single" ? content.body.type : undefined;
    const wrapped =
      body !== undefined && content.bodyName !== undefined && given.has(content.bodyName);
    const bare = !wrapped && body && example && samples.fits(body, example) ? example : undefined;
    const indent = "                ";
    const arguments_ = chosen.members.flatMap((member) => {
      let value: string | undefined;
      if (member.name === "StatusCode") {
        value = String(status);
      } else if (member.name === "Body" && body) {
        const sample = wrapped ? given.get(content.bodyName!) : bare;
        // A body that may be left out is, unless there is an example of it.
        if (member.optional && !sample) return [];
        value = samples.value(body, sample, { target, indent });
      } else {
        const header: ParameterModel | undefined = content.headers[headers.indexOf(member.name)];
        const sample = header && (given.get(header.name) ?? header.example);
        if (!header || (member.optional && !sample)) return [];
        const { type, constraints } = header;
        value = samples.value(type, sample, { target: header.source, indent, constraints });
      }
      if (value === undefined && member.optional) return [];
      return [`${indent}${member.name}: ${value ?? "default!"}`];
    });
    const list = arguments_.length ? `(\n${arguments_.join(",\n")})` : "()";
    return `${task}.FromResult<${result}>(\n            new ${result}.${chosen.found.name}${list});`;
  }

  return contracts.map(({ service, operations }) => {
    const relative = service.file.split("/").slice(0, -1);
    const namespace = [options.host, "Services", ...relative].join(".");
    const name = service.name.replace(/^I/, "");
    const contract = `global::${service.namespace}.${service.name}`;
    const methods = operations.map((entry) => {
      const { operation, parameters } = entry;
      const result = `global::${service.namespace}.${operation.result.name}`;
      const written = options.mocks ? mock(result, entry) : undefined;
      return [
        `    public ${task}<${result}> ${operation.method}(`,
        `${parameters.map((p) => `        ${p.type} ${p.name}`).join(",\n")}) =>`,
        `        ${written ?? notImplemented}`,
      ].join("\n");
    });
    const lines = [
      "// Created once by Sheridan.Typespec.Aspnet. This file is yours to change.",
      ...(deprecated
        ? [
            "// The spec marks something here as deprecated.",
            "#pragma warning disable CS0612, CS0618",
          ]
        : []),
      "",
      `namespace ${namespace};`,
      "",
      ...docComment(service.group.doc),
      `public class ${name} : ${contract}`,
      "{",
      methods.join("\n\n"),
      "}",
    ];
    return {
      path: [`${options.host}`, "Services", ...relative, `${name}.cs`].join("/"),
      content: `${lines.join("\n")}\n`,
    };
  });
}
