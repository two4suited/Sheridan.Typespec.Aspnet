import type { ApiModel, TypeRef } from "../../model/types.js";

/** True when C# holds the type by reference, so that `?` does not make another type of it. */
export function isReference(model: ApiModel, ref: TypeRef): boolean {
  if (ref.kind === "nullable") return isReference(model, ref.type);
  if (ref.kind === "array" || ref.kind === "record") return true;
  if (ref.kind === "literal") return typeof ref.value === "string";
  const builtinReference = (name: string | undefined) =>
    ["string", "bytes", "url"].includes(name ?? "");
  if (ref.kind === "scalar") return builtinReference(ref.name);
  if (ref.kind !== "named") return false;
  const declared = model.types.get(ref.id)!;
  if (declared.kind === "scalar") return builtinReference(declared.builtin);
  return declared.kind === "model";
}
