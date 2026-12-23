// How the value of a response header is written, in either style.
import type { ApiModel, ParameterModel, TypeRef } from "../../model/types.js";
import { mapScalar } from "./scalars.js";

/**
 * An expression giving the text of a header, or null when there is nothing to send. Undefined when
 * the header cannot be written, which is reported when the result is named.
 */
export type HeaderWriter = (
  header: Pick<ParameterModel, "type" | "encoding" | "wireName" | "source">,
  value: string,
  type: string,
) => string | undefined;

const bare = (ref: TypeRef): TypeRef => (ref.kind === "nullable" ? bare(ref.type) : ref);

export function headerWriter(
  model: ApiModel,
  rootNamespace: string,
  refuse: (what: string, header: Pick<ParameterModel, "source">) => void,
): HeaderWriter {
  const parameters = `global::${rootNamespace}.Requests.Parameters`;

  /** The converter of an encoded value, when its type has none of its own. */
  function converter(ref: TypeRef, header: Pick<ParameterModel, "encoding">): string | undefined {
    const value = bare(ref);
    let builtin = value.kind === "scalar" ? value.name : undefined;
    if (value.kind === "named") {
      const declared = model.types.get(value.id)!;
      if (declared.kind === "scalar") builtin = declared.builtin;
    }
    const name =
      builtin &&
      mapScalar(builtin, header.encoding)
        ?.attributes.map((a) => /^JsonConverter\(typeof\((\w+)\)\)$/.exec(a)?.[1])
        .find(Boolean);
    return name ? `global::${rootNamespace}.Serialization.${name}` : undefined;
  }

  function holdsRecordsOrLists(ref: TypeRef): boolean {
    const value = bare(ref);
    if (value.kind === "named") {
      const kind = model.types.get(value.id)!.kind;
      return kind === "model";
    }
    return ["array", "record", "tuple", "unknown"].includes(value.kind);
  }

  return (header, value, type) => {
    const ref = bare(header.type);
    const item = ref.kind === "array" ? bare(ref.element) : ref;
    if (holdsRecordsOrLists(item)) {
      refuse(`${item.kind} written as text in "${header.wireName}"`, header);
      return undefined;
    }
    const used = converter(item, header);
    const itemType = ref.kind === "array" ? undefined : type;
    const write = (text: string, held: string) =>
      used
        ? `${parameters}.Write<${held}, ${used}>(${text})`
        : `${parameters}.Write<${held}>(${text})`;
    if (ref.kind !== "array") {
      return itemType!.replace(/\?$/, "") === "string" ? value : write(value, itemType!);
    }
    // The item type is that of the member, without its brackets.
    const element = type
      .replace(/\?$/, "")
      .replace(/^global::System\.Collections\.Generic\.IEnumerable<(.*)>$/, "$1[]")
      .replace(/\[\]$/, "");
    // Set-Cookie is the one header whose values cannot share a line (RFC 6265, section 3).
    const list = header.wireName.toLowerCase() === "set-cookie" ? "Items" : "Join";
    return element === "string"
      ? `${parameters}.${list}(${value})`
      : `${parameters}.${list}(${value}, item => ${write("item", element)})`;
  };
}
