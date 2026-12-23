// The first implementation of each service, written to the host project once (ADR 0033).
import type { ApiModel, ParameterModel, Sample } from "../../model/types.js";
import { namespacePart, type Names } from "../../naming/names.js";
import type { ServiceName } from "../../naming/services.js";
import type { ProjectFile } from "../../scaffold/projects.js";
import { sampleWriter } from "./samples.js";
import type { ResultCase, ServiceContract, TypeText } from "./services.js";
import { docComment } from "./writer.js";

const task = "global::System.Threading.Tasks.Task";
const notImplemented = "throw new global::System.NotImplementedException();";

/** The status a case answers with, when it is one of success. */
function successStatus({ found }: ResultCase): number | undefined {
  const { status, isError } = found.response;
  if (status === "default") return isError ? undefined : 200;
  const from = typeof status === "number" ? status : status.start;
  return from >= 200 && from < 300 ? from : undefined;
}

/** The cases a mock may return, a default response only when no other can be. */
function successes(cases: ResultCase[]) {
  const found = cases.flatMap((chosen) => {
    const status = successStatus(chosen);
    return status === undefined ? [] : [{ chosen, status }];
  });
  const stated = found.filter(({ chosen }) => chosen.found.response.status !== "default");
  return stated.length > 0 ? stated : found.slice(0, 1);
}

/** True when the spec marks something deprecated, which developer code may then name. */
export function hasDeprecations(model: ApiModel): boolean {
  const groups = model.services.flatMap((service) => service.groups);
  return (
    groups.some((group) => [group, ...group.operations].some((item) => item.deprecated)) ||
    [...model.types.values()].some(
      (type) =>
        type.deprecated ||
        (type.kind === "model" && type.properties.some((property) => property.deprecated)),
    )
  );
}

/** An interface a host must register, and the class a line registering it names. */
export interface Registration {
  contract: string;
  implementation: string;
}

/**
 * Where the stub of a service is, below `Services/`, and what it is called. A generated type with
 * the stub's full name would be ambiguous in the host, so the stub then takes another.
 */
function stubName(names: Names, host: string, { file, name }: ServiceName) {
  // A folder keeps the name that the platform allows; the namespace keeps the spec's.
  const folders = file.split("/").slice(0, -1);
  const parts = folders.map(namespacePart);
  const namespace = [host, "Services", ...parts].join(".");
  const taken = new Set(
    [...names.types.values(), ...names.services].map((type) => `${type.namespace}.${type.name}`),
  );
  const wanted = name.replace(/^I/, "");
  let free = wanted;
  for (let number = 1; taken.has(`${namespace}.${free}`); number++) {
    free = `${wanted}Stub${number > 1 ? number : ""}`;
  }
  return { folders, parts, namespace, name: free };
}

/** What to register: the stubs of the host or, without one, classes of the developer's own. */
export function registrations(names: Names, host: string, scaffolded = true): Registration[] {
  return names.services.map((service) => {
    const stub = stubName(names, host, service);
    return {
      contract: `global::${service.namespace}.${service.name}`,
      implementation: scaffolded
        ? `global::${stub.namespace}.${stub.name}`
        : `Your${stub.parts.join("")}${stub.name}`,
    };
  });
}

/** The line of C# that registers a service for each request. */
export function registrationLine({ contract, implementation }: Registration): string {
  return `builder.Services.AddScoped<${contract}, ${implementation}>();`;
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
  options: { host: string; mocks: boolean; rootNamespace: string },
): ProjectFile[] {
  const samples = sampleWriter(model, names, typeOf);
  const deprecated = hasDeprecations(model);

  /**
   * What an example says of one case: its body and headers, or undefined when it is of another
   * response. An example is of the whole response: either the body, or an object holding it.
   */
  function match(example: Sample, { chosen, status }: ReturnType<typeof successes>[number]) {
    const { content } = chosen.found;
    const given = new Map(example.kind === "object" ? example.properties : []);
    const body = content.body?.kind === "single" ? content.body.type : undefined;
    const headers = content.headers.filter((header) => given.has(header.name));
    if (!body) return headers.length > 0 ? { given, body: undefined } : undefined;
    if (content.bodyName !== undefined && given.has(content.bodyName)) {
      return { given, body: given.get(content.bodyName) };
    }
    // Without a property declaring the body, its properties lie among the headers.
    const declared = body.kind === "named" ? model.types.get(body.id) : undefined;
    const outside = new Set(content.headers.map((header) => header.name));
    const own =
      declared?.kind === "model" && example.kind === "object" && content.bodyName === undefined
        ? {
            ...example,
            properties: example.properties.filter(([name]) => !outside.has(name)),
          }
        : example;
    if (samples.fits(body, own)) return { given, body: own };
    // The status code of an implicit body lies among its properties too.
    const rest = own.kind === "object" && {
      ...own,
      properties: own.properties.filter(
        ([, value]) => !(value.kind === "number" && Number(value.text) === status),
      ),
    };
    return rest && samples.fits(body, rest) ? { given, body: rest } : undefined;
  }

  /** The case to return and the example for it, preferring one that names its status. */
  function choose(entry: ServiceContract["operations"][number]) {
    const cases = successes(entry.cases);
    const matches = (entry.operation.operation.examples ?? []).flatMap((example) =>
      cases.flatMap((found) => {
        const matched = match(example, found);
        if (!matched) return [];
        const named = [...matched.given.values()].some(
          (value) => value.kind === "number" && Number(value.text) === found.status,
        );
        return [{ ...found, ...matched, named }];
      }),
    );
    const best = matches.find((found) => found.named) ?? matches[0];
    if (best) return best;
    return cases[0] && { ...cases[0], given: new Map<string, Sample>(), body: undefined };
  }

  function mock(
    result: string,
    entry: ServiceContract["operations"][number],
    writer: ReturnType<typeof samples.forClass>,
  ) {
    const found = choose(entry);
    if (!found) return undefined;
    const { chosen, status, given } = found;
    const { content, headers } = chosen.found;
    const target = entry.operation.operation.source;
    const body = content.body?.kind === "single" ? content.body.type : undefined;
    const indent = "                ";
    const forget = writer.checkpoint();
    const arguments_: string[] = [];
    for (const member of chosen.members) {
      let value: string | undefined;
      if (member.name === "StatusCode") {
        value = String(status);
      } else if (member.name === "Body" && content.body?.kind === "file") {
        if (member.optional) continue;
        value = `new global::${options.rootNamespace}.FileContent(new global::System.IO.MemoryStream(global::System.Text.Encoding.UTF8.GetBytes("Sample file.")))`;
      } else if (member.name === "Body" && content.body?.kind === "stream") {
        // A stream that gives nothing, which ends at once.
        const item = member.type.replace(
          /^global::System\.Collections\.Generic\.IAsyncEnumerable<(.*)>$/,
          "$1",
        );
        value = `global::System.Linq.AsyncEnumerable.Empty<${item}>()`;
      } else if (member.name === "Body" && body) {
        // A body that may be left out is, unless there is an example of it.
        if (member.optional && !found.body) continue;
        value = writer.value(body, found.body, { target, indent });
      } else {
        const header: ParameterModel | undefined = content.headers[headers.indexOf(member.name)];
        const sample = header && (given.get(header.name) ?? header.example);
        if (!header || (member.optional && !sample)) continue;
        const { type, constraints } = header;
        value = writer.value(type, sample, { target: header.source, indent, constraints });
      }
      if (value === undefined) {
        if (member.optional) continue;
        // Something required cannot be made, so there is no honest answer.
        forget();
        return undefined;
      }
      arguments_.push(`${indent}${member.name}: ${value}`);
    }
    const list = arguments_.length ? `(\n${arguments_.join(",\n")})` : "()";
    return `${task}.FromResult<${result}>(\n            new ${result}.${chosen.found.name}${list});`;
  }

  return contracts.map(({ service, operations }) => {
    const { folders: relative, namespace, name } = stubName(names, options.host, service);
    const contract = `global::${service.namespace}.${service.name}`;
    const writer = samples.forClass([name, ...operations.map((o) => o.operation.method)]);
    const methods = operations.map((entry) => {
      const { operation, parameters } = entry;
      const result = `global::${service.namespace}.${operation.result.name}`;
      const written = options.mocks ? mock(result, entry, writer) : undefined;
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
      ...(service.handler ? [] : docComment(service.group.doc)),
      `public class ${name} : ${contract}`,
      "{",
      [...methods, ...writer.methods()].join("\n\n"),
      "}",
    ];
    return {
      path: [`${options.host}`, "Services", ...relative, `${name}.cs`].join("/"),
      content: `${lines.join("\n")}\n`,
    };
  });
}
