// Bodies that are not models, whose values are written as their `@encode` says (ADR 0131). They
// are held in a generated type that names the converter, in either style.
import type { ApiModel, BodyEncodingModel, BodyModel } from "../../model/types.js";
import { isReference } from "./references.js";
import { mapScalar } from "./scalars.js";

/** The wire types that a document gives a format of their own. */
const formatted = /^(u?int(8|16|32|64)|float(32|64))$/;

/** True when the encoding can be generated. */
export const canEncode = ({ scalar, encoding }: BodyEncodingModel) =>
  mapScalar(scalar, encoding) !== undefined;

/** The converter of an encoded value, or undefined where .NET's own format is the one declared. */
export function converterOf(rootNamespace: string, { scalar, encoding }: BodyEncodingModel) {
  const mapped = mapScalar(scalar, encoding);
  if (!mapped) return undefined;
  const serialization = `global::${rootNamespace}.Serialization`;
  if (mapped.attributes.some((attribute) => attribute.startsWith("JsonNumberHandling"))) {
    return `${serialization}.NumberTextConverter<${mapped.type}>`;
  }
  const name = mapped.attributes
    .map((attribute) => /^JsonConverter\(typeof\((\w+)\)\)$/.exec(attribute)?.[1])
    .find(Boolean);
  return name && `${serialization}.${name}`;
}

/** The C# type that stands for a wire type in the document. */
function wireType(name: string): string {
  if (name === "string") return "string";
  return formatted.test(name) ? mapScalar(name)!.type : "object";
}

/**
 * The C# type holding a body for the serializer and the document, or undefined when the body is
 * sent as its own type. `declared` is the type of the body in a signature or a result.
 */
export function encodedBody(
  model: ApiModel,
  rootNamespace: string,
  body: BodyModel,
  declared: string,
): string | undefined {
  if (body.kind !== "single" || !body.encoded) return undefined;
  const converter = converterOf(rootNamespace, body.encoded);
  if (!converter) return undefined;
  // A value that may be null keeps its `?`; one that may only be left out does not.
  const nullable = body.type.kind === "nullable" && !isReference(model, body.type);
  const held = nullable ? declared : declared.replace(/\?$/, "");
  const wire = wireType(body.encoded.encoding.wireType);
  return `global::${rootNamespace}.Serialization.EncodedBody<${held}, ${converter}, ${wire}>`;
}
