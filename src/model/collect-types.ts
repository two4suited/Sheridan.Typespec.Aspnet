import {
  getDeprecated,
  getDiscriminator,
  getDoc,
  getLifecycleVisibilityEnum,
  getVisibilityForClass,
  isArrayModelType,
  isErrorModel,
  isNeverType,
  isNullType,
  isRecordModelType,
  isTemplateInstance,
  isUnknownType,
  isVoidType,
  resolveEncodedName,
  serializeValueAsJson,
  type Model,
  type ModelProperty,
  type Namespace,
  type Program,
  type Scalar,
  type Type,
  type Union,
} from "@typespec/compiler";
import { reportDiagnostic } from "../lib.js";
import type { Documented, PropertyModel, TypeDeclaration, TypeId, TypeRef } from "./types.js";

export function namespacePath(namespace: Namespace | undefined): string[] {
  const names: string[] = [];
  for (let current = namespace; current?.name; current = current.namespace) {
    names.unshift(current.name);
  }
  return names;
}

export function documentation(program: Program, type: Type): Documented {
  const doc = getDoc(program, type);
  const deprecated = getDeprecated(program, type);
  return { ...(doc && { doc }), ...(deprecated && { deprecated }) };
}

/** Turns TypeSpec types into references, declaring named ones in a shared table. */
export class TypeCollector {
  readonly types = new Map<TypeId, TypeDeclaration>();
  /** Declared types, keyed by the TypeSpec type and then by which properties were kept. */
  readonly #ids = new Map<Type, Map<string, TypeId>>();

  constructor(private readonly program: Program) {}

  reference(type: Type, usage: string[]): TypeRef {
    if (isUnknownType(type)) return { kind: "unknown" };
    if (isNullType(type)) return { kind: "null" };

    switch (type.kind) {
      case "Scalar":
        return this.#scalar(type, usage);
      case "Model":
        return this.#model(type, usage);
      case "Union":
        return this.#union(type, usage);
      case "Enum":
        return this.#declare(type, "", (id) => ({
          ...this.#base(id, type, type.name, type.namespace, usage),
          kind: "enum",
          members: [...type.members.values()].map((member) => ({
            ...documentation(this.program, member),
            name: member.name,
            value: member.value ?? member.name,
          })),
        }));
      case "ModelProperty":
        return this.reference(type.type, usage);
      case "EnumMember":
        return { kind: "literal", value: type.value ?? type.name };
      case "UnionVariant":
        return this.reference(type.type, usage);
      case "String":
      case "Number":
      case "Boolean":
        return { kind: "literal", value: type.value };
      case "StringTemplate":
        if (type.stringValue !== undefined) {
          return { kind: "literal", value: type.stringValue };
        }
        return this.#unsupported(type, "string template with unknown parts");
      case "Tuple":
        return {
          kind: "tuple",
          elements: type.values.map((value, index) =>
            this.reference(value, [...usage, `item${index + 1}`]),
          ),
        };
      default:
        return this.#unsupported(type, isVoidType(type) ? "void" : type.kind);
    }
  }

  /** A model's own properties, leaving out those typed `never`. */
  properties(model: Model, usage: string[], keep?: (property: ModelProperty) => boolean) {
    const lifecycle = getLifecycleVisibilityEnum(this.program);
    const properties: PropertyModel[] = [];
    for (const property of model.properties.values()) {
      if (isNeverType(property.type) || (keep && !keep(property))) continue;
      properties.push({
        ...documentation(this.program, property),
        name: property.name,
        wireName: resolveEncodedName(this.program, property, "application/json"),
        type: this.reference(property.type, [...usage, property.name]),
        optional: property.optional,
        ...(property.defaultValue && {
          default: serializeValueAsJson(this.program, property.defaultValue, property),
        }),
        visibility: [...getVisibilityForClass(this.program, property, lifecycle)].map(
          (member) => member.name,
        ),
        source: property,
      });
    }
    return properties;
  }

  /**
   * Declares the body part of a model whose other properties travel outside the body, such as in
   * headers. The result is distinct from the full model.
   */
  bodyOnly(model: Model, usage: string[], keep: (property: ModelProperty) => boolean): TypeRef {
    const kept = [...model.properties.values()].filter(keep).map((property) => property.name);
    return this.#declare(model, `body:${kept.join(",")}`, (id) => ({
      ...this.#base(id, model, undefined, model.namespace, usage),
      kind: "model",
      properties: this.properties(model, usage, keep),
      isError: isErrorModel(this.program, model),
    }));
  }

  #model(model: Model, usage: string[]): TypeRef {
    // `Item[]`, `Array<Item>` and `model Items is Array<Item>` are all just arrays.
    if (isArrayModelType(this.program, model)) {
      return { kind: "array", element: this.reference(model.indexer.value, usage) };
    }
    // A record with nothing else declared is a dictionary.
    if (isRecordModelType(this.program, model) && model.properties.size === 0 && !model.baseModel) {
      return { kind: "record", value: this.reference(model.indexer.value, usage) };
    }

    return this.#declare(model, "", (id) => {
      // `extends Record<T>` adds a dictionary rather than a base type.
      const base = model.baseModel;
      const recordBase = base && isRecordModelType(this.program, base) && base.name === "Record";
      const extra = model.indexer?.value ?? (recordBase ? base.indexer?.value : undefined);
      const discriminator = getDiscriminator(this.program, model);
      const baseRef = base && !recordBase ? this.reference(base, usage) : undefined;
      const declaration: TypeDeclaration = {
        ...this.#base(id, model, model.name || undefined, model.namespace, usage),
        kind: "model",
        ...(baseRef?.kind === "named" && { base: baseRef.id }),
        properties: this.properties(model, this.#path(model.name, usage)),
        ...(extra && { additionalProperties: this.reference(extra, [...usage, "value"]) }),
        ...(discriminator && { discriminator: discriminator.propertyName }),
        isError: isErrorModel(this.program, model),
      };
      // Derived models travel wherever this one does, even if nothing else names them.
      if (discriminator) {
        for (const derived of model.derivedModels) {
          this.reference(derived, usage);
        }
      }
      return declaration;
    });
  }

  #union(union: Union, usage: string[]): TypeRef {
    const variants = [...union.variants.values()];
    const nonNull = variants.filter((variant) => !isNullType(variant.type));
    const nullable = nonNull.length < variants.length;
    if (nullable && nonNull.length === 0) return { kind: "null" };
    // `T | null` is a nullable T, not a union.
    if (nullable && nonNull.length === 1 && !union.name) {
      return { kind: "nullable", type: this.reference(nonNull[0].type, usage) };
    }

    const reference = this.#declare(union, "", (id) => ({
      ...this.#base(id, union, union.name, union.namespace, usage),
      kind: "union",
      variants: nonNull.map((variant, index) => {
        const name = typeof variant.name === "string" ? variant.name : undefined;
        return {
          ...documentation(this.program, variant),
          name,
          type: this.reference(variant.type, [
            ...this.#path(union.name, usage),
            name ?? `variant${index + 1}`,
          ]),
        };
      }),
    }));
    return nullable ? { kind: "nullable", type: reference } : reference;
  }

  #scalar(scalar: Scalar, usage: string[]): TypeRef {
    if (this.#isBuiltin(scalar)) return { kind: "scalar", name: scalar.name };

    return this.#declare(scalar, "", (id) => {
      let builtin = scalar.baseScalar;
      while (builtin && !this.#isBuiltin(builtin)) builtin = builtin.baseScalar;
      return {
        ...this.#base(id, scalar, scalar.name, scalar.namespace, usage),
        kind: "scalar",
        builtin: builtin?.name,
      };
    });
  }

  #isBuiltin(scalar: Scalar): boolean {
    return scalar.namespace?.name === "TypeSpec" && !scalar.namespace.namespace?.name;
  }

  /** Inline types are located by their use; named types start a new path. */
  #path(name: string | undefined, usage: string[]): string[] {
    return name ? [name] : usage;
  }

  #base(
    id: TypeId,
    type: Type,
    name: string | undefined,
    namespace: Namespace | undefined,
    usage: string[],
  ) {
    const args =
      isTemplateInstance(type) && "templateMapper" in type ? (type.templateMapper?.args ?? []) : [];
    return {
      ...documentation(this.program, type),
      id,
      name,
      namespace: namespacePath(namespace),
      templateArguments: args.flatMap((argument) =>
        // Value arguments are not types and do not take part in naming.
        "entityKind" in argument && argument.entityKind === "Type"
          ? [this.reference(argument, usage)]
          : [],
      ),
      usage,
      source: type,
    };
  }

  /** Returns the existing declaration for a type, or builds it. Safe for recursive types. */
  #declare(type: Type, variant: string, build: (id: TypeId) => TypeDeclaration): TypeRef {
    let variants = this.#ids.get(type);
    if (!variants) this.#ids.set(type, (variants = new Map()));
    const existing = variants.get(variant);
    if (existing) return { kind: "named", id: existing };

    let count = 0;
    for (const ids of this.#ids.values()) count += ids.size;
    const id = `t${count + 1}`;
    variants.set(variant, id);
    // Hold the place so the table lists types in the order first used.
    this.types.set(id, undefined as unknown as TypeDeclaration);
    this.types.set(id, build(id));
    return { kind: "named", id };
  }

  #unsupported(type: Type, what: string): TypeRef {
    reportDiagnostic(this.program, {
      code: "unsupported-type",
      format: { kind: what },
      target: type,
    });
    return { kind: "unknown" };
  }
}
