// Bodies that are not models, whose values are written as their `@encode` says (ADR 0131). They
// are held in a generated type that names the converter, in either style.
import type { Type } from "@typespec/compiler";
import type {
  ApiModel,
  BodyEncodingModel,
  BodyModel,
  EventModel,
  TypeRef,
} from "../../model/types.js";
import { isForm, isJson, isXml } from "./body-formats.js";
import { isReference } from "./references.js";
import { mapScalar } from "./scalars.js";
import type { TypeText } from "./services.js";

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

/** True for `uint8`, or a scalar that derives from it. */
export function isByte(model: ApiModel, ref: TypeRef): boolean {
  if (ref.kind === "scalar") return ref.name === "uint8";
  const type = ref.kind === "named" ? model.types.get(ref.id) : undefined;
  return type?.kind === "scalar" && type.builtin === "uint8";
}

/** True for `bytes`, or a scalar that derives from it, and not for a list of `uint8`. */
export function isBytes(model: ApiModel, ref: TypeRef): boolean {
  if (ref.kind === "nullable") return isBytes(model, ref.type);
  if (ref.kind === "scalar") return ref.name === "bytes";
  const type = ref.kind === "named" ? model.types.get(ref.id) : undefined;
  return type?.kind === "scalar" && type.builtin === "bytes";
}

/** True for a list of `uint8`, or for a list or dictionary that holds one. */
export function holdsByteList(model: ApiModel, ref: TypeRef): boolean {
  if (ref.kind === "nullable") return holdsByteList(model, ref.type);
  if (ref.kind === "record") return holdsByteList(model, ref.value);
  if (ref.kind !== "array") return false;
  return isByte(model, ref.element) || holdsByteList(model, ref.element);
}

/**
 * The converter of a value that no property declares and that holds a list of `uint8`, or
 * undefined for any other. .NET writes such a list as base64 text, as it does `bytes`, where the
 * spec has an array of numbers. `declared` is the C# type: another kind of list is written so.
 */
function byteListConverter(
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

/**
 * The converter of a value that no property declares: that of its encoding, or of the lists of
 * `uint8` it holds. Undefined where the settings already write it as the spec says.
 */
export function sentConverter(
  model: ApiModel,
  rootNamespace: string,
  ref: TypeRef,
  declared: string,
  encoded: BodyEncodingModel | undefined,
): string | undefined {
  return (
    byteListConverter(model, rootNamespace, ref, declared, encoded) ??
    (encoded && converterOf(rootNamespace, encoded))
  );
}

/** The settings that read and write such a value, or those of every other value. */
export function valueOptions(
  model: ApiModel,
  rootNamespace: string,
  ref: TypeRef,
  declared: string,
  encoded: BodyEncodingModel | undefined,
): string {
  const converter = sentConverter(model, rootNamespace, ref, declared, encoded);
  const settings = `global::${rootNamespace}.Serialization.AdditionalJson`;
  return converter ? `${settings}.With<${converter}>.Options` : `${settings}.Options`;
}

/** The C# type that stands for a wire type in the document. */
function wireType(name: string): string {
  if (name === "string") return "string";
  return formatted.test(name) ? mapScalar(name)!.type : "object";
}

/**
 * True for a list of `uint8` that is read and sent as the bytes it holds, which it is when no
 * content type can write a list of numbers.
 */
function sentAsBytes(model: ApiModel, body: Extract<BodyModel, { kind: "single" }>): boolean {
  const type = body.type.kind === "nullable" ? body.type.type : body.type;
  return (
    type.kind === "array" &&
    isByte(model, type.element) &&
    !body.encoded &&
    !body.contentTypes.some((t) => isJson(t) || isForm(t) || isXml(t))
  );
}

/** True for a body read and sent as the bytes it holds, with no `@encode` to write them as text. */
export function isRawBytes(model: ApiModel, body: BodyModel): boolean {
  return (
    body.kind === "single" &&
    !body.encoded &&
    (isBytes(model, body.type) || sentAsBytes(model, body))
  );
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
  if (body.kind !== "single" || sentAsBytes(model, body)) return undefined;
  const converter = sentConverter(model, rootNamespace, body.type, declared, body.encoded);
  if (!converter) return undefined;
  // A value that may be null keeps its `?`; one that may only be left out does not.
  const nullable = body.type.kind === "nullable" && !isReference(model, body.type);
  const held = nullable ? declared : declared.replace(/\?$/, "");
  const wire = wireType(body.encoded?.encoding.wireType ?? "uint8");
  return `global::${rootNamespace}.Serialization.EncodedBody<${held}, ${converter}, ${wire}>`;
}

/** The type describing the data of an event that a converter writes, or undefined. */
export function eventData(
  model: ApiModel,
  rootNamespace: string,
  event: EventModel,
  source: Type,
  typeOf: TypeText,
): string | undefined {
  const { type, encoded } = event;
  // Only data sent as JSON is read by the converter.
  if (!type || !isJson(event.contentType)) return undefined;
  if (!encoded && !holdsByteList(model, type)) return undefined;
  const body: BodyModel = {
    kind: "single",
    type,
    contentTypes: [event.contentType],
    ...(encoded && { encoded }),
  };
  return encodedBody(model, rootNamespace, body, typeOf(type, source, true)!);
}
