// The name, summary and OpenAPI metadata of each operation, whatever the style.
import type { ApiModel } from "../../model/types.js";
import type { ServiceContract } from "./services.js";
import type { Binding } from "./binding.js";
import { stringLiteral } from "./writer.js";
import { isReference } from "./references.js";
import { documentedCases } from "./responses.js";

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

export function documentationWriter(
  model: ApiModel,
  rootNamespace: string,
  openapi: boolean,
  /** MVC lists more content types for a body than the action takes. */
  controllers = false,
) {
  const documentation = `global::${rootNamespace}.Documentation`;
  const names = new Set<string>();

  return function describe(
    group: string,
    contract: ServiceContract["operations"][number],
    binding: Binding,
  ): Documentation {
    const operation = contract.operation.operation;
    const wanted = group ? `${group}_${operation.name}` : operation.name;
    let name = wanted;
    for (let number = 2; names.has(name.toLowerCase()); number++) name = `${wanted}${number}`;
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
    const responses = documentedCases(model, contract).map(({ key, found, body }) => {
      const { response, content } = found.found;
      const headers = content.headers.map((header, index) => {
        const member = found.members.find((m) => m.name === found.found.headers[index])!;
        const held = isReference(model, header.type);
        return `new ${documentation}.DocumentedHeader(${stringLiteral(header.wireName)}, ${typeOf(member.type.replace(/\?$/, ""), held)}, ${!header.optional})`;
      });
      const parts = [
        stringLiteral(key),
        ...(body
          ? [`Body: typeof(${body.type})`, `ContentType: ${stringLiteral(body.contentType)}`]
          : []),
        ...(headers.length ? [`Headers: ${array("DocumentedHeader", headers)}`] : []),
      ];
      // A response without a body is added by the transformer, as `void` has no schema.
      if (typeof response.status === "number" && body) {
        const types = `new string[] { ${stringLiteral(body.contentType)} }`;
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
    // ASP.NET Core says a body it reads is "application/json", or for a controller also others.
    const listed = controllers || body?.contentTypes.join() !== "application/json";
    const types = body && !byHand && listed ? body.contentTypes : [];
    const parts = [
      array("DocumentedResponse", responses),
      ...(types.length ? [`SentAs: new string[] { ${types.map(stringLiteral).join(", ")} }`] : []),
      ...(parameters.length ? [`Parameters: ${array("DocumentedParameter", parameters)}`] : []),
      ...(byHand ? [`Request: ${byHand}`] : []),
      ...(operation.deprecated ? ["Deprecated: true"] : []),
    ];
    result.operation = `new ${documentation}.DocumentedOperation(${parts.join(", ")})`;
    return result;
  };
}
