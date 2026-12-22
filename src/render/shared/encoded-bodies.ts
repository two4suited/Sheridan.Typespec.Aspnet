// Bodies that are not models, whose values are written as their `@encode` says (ADR 0131). They
// are held in a generated type that names the converter, in either style.
import type { ApiModel, BodyEncodingModel, BodyModel, TypeRef } from "../../model/types.js";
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

/** True for a list of `uint8`, or for a list or dictionary that holds one. */
function holdsByteList(model: ApiModel, ref: TypeRef): boolean {
  if (ref.kind === "nullable") return holdsByteList(model, ref.type);
  if (ref.kind === "record") return holdsByteList(model, ref.value);
  if (ref.kind !== "array") return false;
  const { element } = ref;
  const type = element.kind === "named" ? model.types.get(element.id) : undefined;
  const builtin =
    element.kind === "scalar" ? element.name : type?.kind === "scalar" ? type.builtin : undefined;
  return builtin === "uint8" || holdsByteList(model, element);
}

/**
 * The converter of a value that no property declares and that holds a list of `uint8`, or
 * undefined for any other. .NET writes such a list as base64 text, as it does `bytes`, where the
 * spec has an array of numbers. `declared` is the C# type: another kind of list is written so.
 */
export function byteListConverter(
  model: ApiModel,
  rootNamespace: string,
  ref: TypeRef,
  declared: string,
  encoded?: BodyEncodingModel,
): string | undefined {
  if (!/\bbyte\[\]/.test(declared) || !holdsByteList(model, ref)) return undefined;
  const serialization = `global::${rootNamespace}.Serialization`;
  const item = (encoded && converterOf(rootNamespace, encoded)) ?? `${serialization}.ByteConverter`;
  return `${serialization}.ArrayItemsConverter<byte, ${item}>`;
}

/** The settings that read and write such a value, or those of every other value. */
export function valueOptions(
  model: ApiModel,
  rootNamespace: string,
  ref: TypeRef,
  declared: string,
): string {
  const converter = byteListConverter(model, rootNamespace, ref, declared);
  const settings = `global::${rootNamespace}.Serialization.AdditionalJson`;
  return converter ? `${settings}.With<${converter}>.Options` : `${settings}.Options`;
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
  if (body.kind !== "single") return undefined;
  const converter =
    byteListConverter(model, rootNamespace, body.type, declared, body.encoded) ??
    (body.encoded && converterOf(rootNamespace, body.encoded));
  if (!converter) return undefined;
  // A value that may be null keeps its `?`; one that may only be left out does not.
  const nullable = body.type.kind === "nullable" && !isReference(model, body.type);
  const held = nullable ? declared : declared.replace(/\?$/, "");
  const wire = wireType(body.encoded?.encoding.wireType ?? "uint8");
  return `global::${rootNamespace}.Serialization.EncodedBody<${held}, ${converter}, ${wire}>`;
}
