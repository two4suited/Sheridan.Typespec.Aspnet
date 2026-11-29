// The names, summaries and OpenAPI metadata of each endpoint.
import type { ApiModel, OperationModel } from "../../model/types.js";
import type { ServiceContract } from "../shared/services.js";
import type { Binding } from "../shared/binding.js";
import { stringLiteral } from "../shared/writer.js";
import { isReference } from "../shared/references.js";

const builder = "global::Microsoft.AspNetCore.Builder";
const openApi = "global::Microsoft.AspNetCore.Http.OpenApiRouteHandlerBuilderExtensions";
const routing = `${builder}.RoutingEndpointConventionBuilderExtensions`;

const statusKey = (status: OperationModel["responses"][number]["status"]) => {
  if (status === "default") return "default";
  if (typeof status === "number") return String(status);
  return status.start % 100 === 0 && status.end === status.start + 99
    ? `${status.start / 100}XX`
    : undefined;
};

/** `typeof` cannot name a nullable reference type. */
const typeOf = (type: string, reference: boolean) =>
  `typeof(${reference ? type.replace(/\?$/, "") : type})`;

export function documentationWriter(model: ApiModel, rootNamespace: string, openapi: boolean) {
  const documentation = `global::${rootNamespace}.Documentation`;
  const names = new Set<string>();

  /** The calls naming and describing an endpoint held in `endpoint`. */
  return function describe(
    group: string,
    contract: ServiceContract["operations"][number],
    binding: Binding,
    endpoint: string,
  ): string[] {
    const operation = contract.operation.operation;
    const wanted = group ? `${group}_${operation.name}` : operation.name;
    let name = wanted;
    for (let number = 2; names.has(name.toLowerCase()); number++) name = `${wanted}${number}`;
    names.add(name.toLowerCase());
    const lines = [`        ${routing}.WithName(${endpoint}, ${stringLiteral(name)});`];
    if (operation.summary) {
      lines.push(
        `        ${openApi}.WithSummary(${endpoint}, ${stringLiteral(operation.summary)});`,
      );
    }
    if (operation.doc) {
      lines.push(
        `        ${openApi}.WithDescription(${endpoint}, ${stringLiteral(operation.doc)});`,
      );
    }
    if (!openapi) return lines;

    const array = (type: string, items: string[]) =>
      `new ${documentation}.${type}[] { ${items.join(", ")} }`;
    const metadata: string[] = [];
    const responses = new Map<string, string>();
    for (const found of contract.cases) {
      const { response, content } = found.found;
      const key = statusKey(response.status);
      if (!key || responses.has(key)) continue;
      const body = content.body && found.members.find((m) => m.name === "Body");
      const sent = content.body?.contentTypes.find((t) => !t.includes("*"));
      const reference = content.body?.kind === "single" && isReference(model, content.body.type);
      const type = body ? typeOf(body.type, reference) : undefined;
      const headers = content.headers.map((header, index) => {
        const member = found.members.find((m) => m.name === found.found.headers[index])!;
        const held = isReference(model, header.type);
        return `new ${documentation}.DocumentedHeader(${stringLiteral(header.wireName)}, ${typeOf(member.type.replace(/\?$/, ""), held)}, ${!header.optional})`;
      });
      const parts = [
        stringLiteral(key),
        ...(type
          ? [`Body: ${type}`, `ContentType: ${stringLiteral(sent ?? "application/json")}`]
          : []),
        ...(headers.length ? [`Headers: ${array("DocumentedHeader", headers)}`] : []),
      ];
      responses.set(key, `new ${documentation}.DocumentedResponse(${parts.join(", ")})`);
      // A response without a body is added by the transformer, as `void` has no schema.
      if (typeof response.status === "number" && type) {
        const types = `new string[] { ${stringLiteral(sent ?? "application/json")} }`;
        metadata.push(
          `new global::Microsoft.AspNetCore.Http.ProducesResponseTypeMetadata(${response.status}, ${type}, ${types})`,
        );
      }
    }

    // Inputs the handler declares as text, or not at all.
    const parameters = operation.parameters.flatMap((input, index) => {
      const given = contract.parameters[index];
      // OpenAPI says which content types a body takes with the body.
      if (binding.converted && input.wireName.toLowerCase() === "content-type") return [];
      const declared = binding.parameters.find((p) => p.name === given.name);
      const plain = given.type.replace(/\?$/, "");
      const shown = declared?.type.replace(/\?$/, "") === plain;
      if (shown && !declared?.attributes?.length) return [];
      const reference = isReference(model, input.type);
      const parts = [
        stringLiteral(input.wireName),
        stringLiteral(input.in),
        ...(shown ? [] : [`Type: ${typeOf(plain, reference)}`]),
        ...(input.optional || input.default !== undefined ? [] : ["Required: true"]),
        ...(binding.checks.get(index)?.length
          ? [
              `Constraints: new global::System.ComponentModel.DataAnnotations.ValidationAttribute[] { ${binding.checks.get(index)!.join(", ")} }`,
            ]
          : []),
      ];
      return [`new ${documentation}.DocumentedParameter(${parts.join(", ")})`];
    });

    const body = operation.body;
    const byHand =
      body && !binding.parameters.some((p) => p.source === "body")
        ? `new ${documentation}.DocumentedResponse("body", ${typeOf(contract.parameters[operation.parameters.length].type.replace(/\?$/, ""), true)}, ${stringLiteral(body.contentTypes[0])})`
        : undefined;
    // ASP.NET Core says a body it reads is "application/json".
    const types =
      body && !byHand && body.contentTypes.join() !== "application/json" ? body.contentTypes : [];
    const parts = [
      array("DocumentedResponse", [...responses.values()]),
      ...(types.length ? [`SentAs: new string[] { ${types.map(stringLiteral).join(", ")} }`] : []),
      ...(parameters.length ? [`Parameters: ${array("DocumentedParameter", parameters)}`] : []),
      ...(byHand ? [`Request: ${byHand}`] : []),
      ...(operation.deprecated ? ["Deprecated: true"] : []),
    ];
    metadata.push(`new ${documentation}.DocumentedOperation(${parts.join(", ")})`);
    lines.push(
      `        ${routing}.WithMetadata(`,
      `            ${endpoint},`,
      `${metadata.map((item) => `            ${item}`).join(",\n")});`,
    );
    return lines;
  };
}
