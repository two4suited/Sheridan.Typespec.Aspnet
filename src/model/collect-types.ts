import {
  getDeprecated,
  getDiscriminatedUnion,
  getDiscriminator,
  getDoc,
  getSummary,
  getEffectiveModelType,
  getEncode,
  getFormat,
  getFriendlyName,
  getMaxItems,
  getMaxLength,
  getMaxValueAsNumeric,
  getMaxValueForScalar,
  getMaxValueExclusiveAsNumeric,
  getMaxValueExclusiveForScalar,
  getMinItems,
  getMinLength,
  getMinValueAsNumeric,
  getMinValueForScalar,
  getMinValueExclusiveAsNumeric,
  getMinValueExclusiveForScalar,
  getPatternData,
  getLifecycleVisibilityEnum,
  getVisibilityForClass,
  isArrayModelType,
  isErrorModel,
  isSecret,
  isNeverType,
  isNullType,
  isRecordModelType,
  isTemplateDeclaration,
  isTemplateInstance,
  isUnknownType,
  isVoidType,
  resolveEncodedName,
  serializeValueAsJson,
  walkPropertiesInherited,
  type Enum,
  type IndeterminateEntity,
  type Model,
  type ModelProperty,
  type Namespace,
  type Program,
  type Scalar,
  type Type,
  type Union,
  type UnionVariant,
  type Value,
} from "@typespec/compiler";
import { isVisible, Visibility } from "@typespec/http";
import { reportDiagnostic } from "../lib.js";
import { exampleOf } from "./examples.js";
import type {
  Constraints,
  Documented,
  EncodingModel,
  HeldConstraint,
  ModelDeclaration,
  PropertyModel,
  TypeDeclaration,
  TypeId,
  TypeRef,
  VariantModel,
  VersionRef,
} from "./types.js";

/**
 * The default of a property as JSON. A number too large to hold exactly is given as its text,
 * where the compiler would give none.
 */
export function defaultOf(program: Program, property: ModelProperty) {
  const exact = (value: Value): unknown => {
    if (value.valueKind === "NumericValue") {
      return value.value.asNumber() ?? value.value.toString();
    }
    if (value.valueKind === "ArrayValue") return value.values.map(exact);
    return undefined;
  };
  const value = property.defaultValue!;
  const large =
    value.valueKind === "NumericValue"
      ? value.value.asNumber() === null
      : value.valueKind === "ArrayValue" &&
        value.values.some((v) => v.valueKind === "NumericValue" && v.value.asNumber() === null);
  return large
    ? { default: exact(value), largeDefault: true as const }
    : { default: serializeValueAsJson(program, value, property) };
}

/**
 * True for a type that is `@secret`, or that holds one in a list, a dictionary or a union. A model
 * is not looked into, as it keeps its own secrets.
 */
export function isSecretType(program: Program, held: Type): boolean {
  const seen = new Set<Type>();
  const secret = (type: Type): boolean => {
    if (seen.has(type)) return false;
    seen.add(type);
    if (isSecret(program, type as Parameters<typeof isSecret>[1])) return true;
    if (type.kind === "Scalar") return type.baseScalar !== undefined && secret(type.baseScalar);
    if (type.kind === "Union") return [...type.variants.values()].some((v) => secret(v.type));
    if (type.kind === "Tuple") return type.values.some(secret);
    return type.kind === "Model" && type.indexer !== undefined && secret(type.indexer.value);
  };
  return secret(held);
}

/** True when a property, or one it was copied from, is `@secret`, or its value is. */
export function holdsSecret(program: Program, property: ModelProperty): boolean {
  for (
    let current: ModelProperty | undefined = property;
    current;
    current = current.sourceProperty
  ) {
    if (isSecret(program, current)) return true;
  }
  return isSecretType(program, property.type);
}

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

/** True when a property, or one it was copied from, is in the set. */
export function isExcluded(property: ModelProperty, excluded: ReadonlySet<ModelProperty>): boolean {
  for (
    let current: ModelProperty | undefined = property;
    current;
    current = current.sourceProperty
  ) {
    if (excluded.has(current)) return true;
  }
  return false;
}

/** Which properties a request or response body leaves out. */
export interface BodyRule {
  omits(property: ModelProperty): boolean;
  /** The request phase, such as "Create"; undefined for responses. */
  phase: string | undefined;
}

/** A dictionary with nothing else declared, whether `Record<T>` or an alias of it. */
function isPlainRecord(program: Program, model: Model): boolean {
  return isRecordModelType(program, model) && model.properties.size === 0 && !model.baseModel;
}

/** The scalar a type holds, looking through `T | null`, arrays and dictionaries. */
export function scalarOf(program: Program, type: Type): Scalar | undefined {
  // A record can hold itself (`model Rec is Record<Rec>`), so a type is looked through once.
  const seen = new Set<Type>();
  let current: Type | undefined = type;
  while (current && !seen.has(current)) {
    seen.add(current);
    if (current.kind === "Scalar") return current;
    let held: Type | undefined;
    if (current.kind === "Model" && current.indexer) {
      const holds = isArrayModelType(program, current) || isPlainRecord(program, current);
      if (holds) held = current.indexer.value;
    } else if (current.kind === "Union") {
      const others: UnionVariant[] = [...current.variants.values()].filter(
        (variant) => !isNullType(variant.type),
      );
      if (others.length === 1) held = others[0].type;
    }
    current = held;
  }
  return undefined;
}

/** The `@encode` of a property, or of its scalar type or one that type derives from. */
export function encodingOf(program: Program, property: ModelProperty): EncodingModel | undefined {
  return getEncode(program, property)
    ? encodingModel(getEncode(program, property))
    : typeEncoding(program, property.type);
}

/** The `@encode` of the scalar a type holds, or of one that scalar derives from. */
export function typeEncoding(program: Program, type: Type): EncodingModel | undefined {
  let data: ReturnType<typeof getEncode>;
  for (let scalar = scalarOf(program, type); !data && scalar; scalar = scalar.baseScalar) {
    data = getEncode(program, scalar);
  }
  return encodingModel(data);
}

function encodingModel(data: ReturnType<typeof getEncode>): EncodingModel | undefined {
  if (!data) return undefined;
  // A custom wire type is written as the built-in scalar it derives from.
  let wire = data.type;
  while (wire.baseScalar && !isBuiltin(wire)) wire = wire.baseScalar;
  return { ...(data.encoding && { name: data.encoding }), wireType: wire.name };
}

export function isBuiltin(scalar: Scalar): boolean {
  return scalar.namespace?.name === "TypeSpec" && !scalar.namespace.namespace?.name;
}

/**
 * The constraints on a property, and on its scalar type and the types that one derives from. The
 * nearest declaration of each wins.
 */
export function constraintsOf(program: Program, property: ModelProperty): Constraints | undefined {
  return constraintsOn(program, [property], withoutNull(property.type));
}

/** The constraints on a type, and on the scalars it derives from, where no property holds it. */
export function constraintsOfType(program: Program, type: Type): Constraints | undefined {
  return constraintsOn(program, [], withoutNull(type));
}

/**
 * The constraints on what an array, dictionary or union holds, at any depth. With `held`, the type
 * is itself held by a dictionary, as additional properties are.
 */
export function heldConstraints(program: Program, type: Type, held = false): HeldConstraint[] {
  /** Each limit once, by what it says. */
  const found = new Map<string, HeldConstraint>();
  /** The types around the one being read, so that a type holding itself ends. */
  const around = new Set<Type>();
  /** Those of them found to hold themselves. */
  const again = new Set<Type>();
  /** What has been read, as many ways may lead to one type. */
  const read = new Map<Type, Set<string>>();
  function walk(type: Type, depth: number, held: boolean, within: Cases): void {
    const current = withoutNull(type);
    if (around.has(current)) {
      again.add(current);
      return;
    }
    const how = [depth, held, within.union, within.severalLists].join();
    const before = read.get(current) ?? new Set<string>();
    if (before.has(how)) return;
    read.set(current, before.add(how));
    around.add(current);
    if (current.kind === "Union") {
      const several =
        [...current.variants.values()].filter(({ type }) => holdsList(program, type)).length > 1;
      const cases: Cases = {
        union: true,
        ...((within.severalLists || several) && { severalLists: true }),
      };
      for (const inner of heldBy(program, current)) walk(inner, depth, true, cases);
    } else {
      if (held) add(current, depth, within);
      for (const inner of heldBy(program, current)) walk(inner, depth + 1, true, within);
    }
    around.delete(current);
  }
  function add(type: Type, depth: number, within: Cases): void {
    const constraints = constraintsOn(program, [], type);
    if (!constraints) return;
    const { format, patternMessage, ...limits } = constraints;
    // Other formats are not checked anywhere.
    const checked = format === "uuid" || format === "email" ? format : undefined;
    if (!checked && Object.keys(limits).length === 0) return;
    let builtin = type.kind === "Scalar" ? type : undefined;
    while (builtin && !isBuiltin(builtin)) builtin = builtin.baseScalar;
    const limit: HeldConstraint = {
      depth,
      constraints: {
        ...limits,
        ...(checked && { format: checked }),
        ...(patternMessage !== undefined && { patternMessage }),
      },
      ...(builtin && { builtin: builtin.name }),
      ...(type.kind === "Model" && isArrayModelType(program, type) && { list: true }),
      ...within,
    };
    found.set(JSON.stringify(limit), limit);
  }
  walk(type, held ? 1 : 0, held, {});
  // What a type holding itself holds, itself too, has no last depth. The set grows as it is read.
  const endless = new Set([...again].map(withoutNull));
  for (const type of endless) {
    add(type, 0, { deeper: true });
    for (const inner of heldBy(program, type)) endless.add(withoutNull(inner));
  }
  return [...found.values(), ...refusedNulls(program, type, held)];
}

/**
 * The depths of a value at which a list or dictionary may not hold `null`. A depth that any case of
 * a union allows it at is left out. A type holding itself is read once.
 */
function refusedNulls(program: Program, type: Type, held: boolean): HeldConstraint[] {
  const refused = new Set<number>();
  const allowed = new Set<number>();
  const removable = new Set<number>();
  const around = new Set<Type>();
  const read = new Map<Type, Set<string>>();
  /**
   * `entry` is set for a value of a dictionary, and `replaced` within a list, which a merge patch
   * sends whole.
   */
  function walk(type: Type, depth: number, held: boolean, entry: boolean, replaced: boolean): void {
    const current = withoutNull(type);
    if (held) {
      if (allowsNull(type)) allowed.add(depth);
      else if (nullInCSharp(current)) {
        refused.add(depth);
        if (entry && !replaced) removable.add(depth);
      }
    }
    const before = read.get(current) ?? new Set<string>();
    const how = [depth, replaced].join();
    if (around.has(current) || before.has(how)) return;
    read.set(current, before.add(how));
    around.add(current);
    // A union is judged as the value that holds a case of it.
    const union = current.kind === "Union";
    const list = current.kind === "Model" && isArrayModelType(program, current);
    for (const inner of heldBy(program, current)) {
      if (union) walk(inner, depth, false, false, replaced);
      else walk(inner, depth + 1, true, !list, replaced || list);
    }
    around.delete(current);
  }
  walk(type, held ? 1 : 0, held, held, false);
  return (
    [...refused]
      // What a model does not name is refused a `null` of its own as the JSON is read.
      .filter((depth) => !allowed.has(depth) && !(held && depth === 1))
      .sort((a, b) => a - b)
      .map((depth) => ({
        depth,
        constraints: {},
        notNull: true,
        ...(removable.has(depth) && { removable: true }),
      }))
  );
}

/** True for a type whose values include `null`, as those of `unknown` do. */
function allowsNull(type: Type, seen = new Set<Type>()): boolean {
  if (isNullType(type)) return true;
  if (type.kind === "Intrinsic") return type.name === "unknown";
  if (type.kind !== "Union" || seen.has(type)) return false;
  seen.add(type);
  return [...type.variants.values()].some((variant) => allowsNull(variant.type, seen));
}

/** True for a type whose C# values can be `null`; JSON already refuses it for the others. */
function nullInCSharp(type: Type): boolean {
  if (type.kind === "Model" || type.kind === "String") return true;
  if (type.kind === "Scalar") {
    let builtin: Scalar | undefined = type;
    while (builtin && !isBuiltin(builtin)) builtin = builtin.baseScalar;
    return ["string", "bytes", "url"].includes(builtin?.name ?? "");
  }
  if (type.kind !== "Union") return false;
  // Literals, with `string` or without, are an enum or an open set, both value types.
  const others = [...type.variants.values()].filter(
    ({ type }) => type.kind !== "String" && type.kind !== "Number",
  );
  if (others.length === type.variants.size) return true;
  return !others.every(({ type }) => type.kind === "Scalar" && type.name === "string");
}

/** The cases of a union, or what a list or dictionary holds. */
function heldBy(program: Program, type: Type): Type[] {
  if (type.kind === "Union") return [...type.variants.values()].map((variant) => variant.type);
  return type.kind === "Model" &&
    type.indexer &&
    (isArrayModelType(program, type) || isPlainRecord(program, type))
    ? [type.indexer.value]
    : [];
}

type Cases = Pick<HeldConstraint, "union" | "severalLists" | "deeper">;

/** True for a type C# holds in an array, as it does `bytes`. */
function holdsList(program: Program, type: Type): boolean {
  const current = withoutNull(type);
  if (current.kind === "Model") return isArrayModelType(program, current);
  let scalar = current.kind === "Scalar" ? current : undefined;
  while (scalar && !isBuiltin(scalar)) scalar = scalar.baseScalar;
  return scalar?.name === "bytes";
}

/** `T` for `T | null`, possibly nested, as a merge patch builds it. */
function withoutNull(type: Type): Type {
  while (type.kind === "Union") {
    const others: UnionVariant[] = [...type.variants.values()].filter(
      (variant) => !isNullType(variant.type),
    );
    if (others.length !== 1) break;
    type = others[0].type;
  }
  return type;
}

function constraintsOn(
  program: Program,
  targets: (ModelProperty | Scalar)[],
  type: Type,
): Constraints | undefined {
  const found: Constraints = {};
  for (let scalar = type.kind === "Scalar" ? type : undefined; scalar; scalar = scalar.baseScalar) {
    targets.push(scalar);
  }
  for (const target of targets) {
    const pattern = getPatternData(program, target);
    const values = {
      minLength: getMinLength(program, target),
      maxLength: getMaxLength(program, target),
      pattern: pattern?.pattern,
      patternMessage: pattern?.validationMessage,
      format: getFormat(program, target),
      minItems: getMinItems(program, target),
      maxItems: getMaxItems(program, target),
      minValue:
        getMinValueAsNumeric(program, target)?.toString() ??
        // A limit such as a date is noted, so that it is reported rather than lost.
        (getMinValueForScalar(program, target) ? "not a number" : undefined),
      maxValue:
        getMaxValueAsNumeric(program, target)?.toString() ??
        // A limit such as a date is noted, so that it is reported rather than lost.
        (getMaxValueForScalar(program, target) ? "not a number" : undefined),
      minValueExclusive:
        getMinValueExclusiveAsNumeric(program, target)?.toString() ??
        // A limit such as a date is noted, so that it is reported rather than lost.
        (getMinValueExclusiveForScalar(program, target) ? "not a number" : undefined),
      maxValueExclusive:
        getMaxValueExclusiveAsNumeric(program, target)?.toString() ??
        // A limit such as a date is noted, so that it is reported rather than lost.
        (getMaxValueExclusiveForScalar(program, target) ? "not a number" : undefined),
    };
    for (const [key, value] of Object.entries(values)) {
      const name = key as keyof Constraints;
      if (value !== undefined) (found[name] as unknown) ??= value;
    }
  }
  // Array limits may also be declared on a named array model.
  if (type.kind === "Model" && isArrayModelType(program, type)) {
    found.minItems ??= getMinItems(program, type);
    found.maxItems ??= getMaxItems(program, type);
  }
  const entries = Object.entries(found).filter(([, value]) => value !== undefined);
  return entries.length > 0 ? (Object.fromEntries(entries) as Constraints) : undefined;
}

/** The models that extend one. A template is not a model until it is used. */
function derivedFrom(model: Model): Model[] {
  return model.derivedModels.filter((derived) => !isTemplateDeclaration(derived));
}

/** Turns TypeSpec types into references, declaring named ones in a shared table. */
export class TypeCollector {
  readonly types = new Map<TypeId, TypeDeclaration>();
  #count = 0;
  /** The roots of discriminated merge-patch models whose derived models are patched. */
  readonly #patched = new Set<TypeId>();
  /** Declared types, keyed by the TypeSpec type and then by which properties were kept. */
  #ids = new Map<Type, Map<string, TypeId>>();
  readonly #unversioned = this.#ids;
  #version: VersionRef | undefined;
  readonly #propertyKeys = new Map<ModelProperty, number>();
  /** What is being read, to point at when a type has no place of its own, such as `void`. */
  #site: Type | undefined;

  constructor(private readonly program: Program) {}

  /**
   * Says which version is read next. Each version declares its own types, even those that are the
   * same in all of them (ADR 0020).
   */
  readFor(version: VersionRef | undefined): void {
    this.#version = version;
    this.#ids = version ? new Map() : this.#unversioned;
  }

  /** Reads types for a declaration, which a diagnostic points at if a type cannot be. */
  at<T>(site: Type, read: () => T): T {
    const outer = this.#site;
    this.#site = site;
    try {
      return read();
    } finally {
      this.#site = outer;
    }
  }

  /** The effective models already asked for, by the unnamed model and the properties left out. */
  readonly #effectiveModels = new Map<Model, Map<string, Model>>();

  /**
   * The same object each time: a copy is a new one for every call, and a model that leads back to itself would then be
   * declared again without end.
   */
  #effective(type: Model, rule: BodyRule): Model {
    const omitted = [...walkPropertiesInherited(type)]
      .filter((property) => rule.omits(property))
      .map((property) => property.name)
      .join();
    let known = this.#effectiveModels.get(type);
    if (!known) this.#effectiveModels.set(type, (known = new Map()));
    let model = known.get(omitted);
    if (!model) {
      model = getEffectiveModelType(this.program, type, (property) => !rule.omits(property));
      known.set(omitted, model);
    }
    return model;
  }

  /** The lists and dictionaries being read since the last declared type, to find one that holds itself. */
  #holding = new Set<Model>();

  /**
   * A list or dictionary of what `read` gives, refused when that leads back to it with no declared type between: C# would
   * have to write its name without end.
   */
  #container(model: Model, kind: "array" | "record", read: () => TypeRef): TypeRef {
    const what = kind === "array" ? "list" : "record";
    if (this.#holding.has(model)) return this.#unsupported(model, `${what} that holds itself`);
    this.#holding.add(model);
    try {
      const held = this.#named(model, read);
      return kind === "array" ? { kind, element: held } : { kind, value: held };
    } finally {
      this.#holding.delete(model);
    }
  }

  /**
   * Reads what a list or dictionary holds. One declared by name, such as `model Names is string[]`,
   * is itself where its contents are written.
   */
  #named<T>(model: Model, read: () => T): T {
    // `Item[]` and `Record<Item>` are instances of the built-in models, written where they are used.
    const own = model.name && model.name !== "Array" && model.name !== "Record";
    return own ? this.at(model, read) : read();
  }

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
        return this.#enum(type, usage);
      case "ModelProperty":
        return this.reference(type.type, usage);
      case "EnumMember": {
        const reference = this.#enum(type.enum, usage);
        return reference.kind === "named"
          ? { kind: "enumMember", enum: reference.id, member: type.name }
          : reference;
      }
      case "UnionVariant":
        return this.reference(type.type, usage);
      case "String":
      case "Boolean":
        return { kind: "literal", value: type.value };
      case "Number":
        return {
          kind: "literal",
          value: type.value,
          ...(String(type.value) !== type.valueAsString && { text: type.valueAsString }),
        };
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
        return this.#unsupported(
          type,
          isVoidType(type) ? "void" : isNeverType(type) ? "never" : type.kind,
        );
    }
  }

  /** A model's own properties, leaving out those typed `never` and any a body rule omits. */
  properties(model: Model, usage: string[], rule?: BodyRule) {
    const lifecycle = getLifecycleVisibilityEnum(this.program);
    const properties: PropertyModel[] = [];
    for (const property of model.properties.values()) {
      if (isNeverType(property.type) || rule?.omits(property)) continue;
      const encoding = encodingOf(this.program, property);
      const constraints = constraintsOf(this.program, property);
      const held = heldConstraints(this.program, property.type);
      properties.push({
        ...exampleOf(this.program, property),
        ...(constraints && { constraints }),
        ...(held.length > 0 && { heldConstraints: held }),
        ...documentation(this.program, property),
        ...(encoding && { encoding }),
        name: property.name,
        wireName: resolveEncodedName(this.program, property, "application/json"),
        type: this.at(property, () =>
          rule
            ? this.body(property.type, [...usage, property.name], rule)
            : this.reference(property.type, [...usage, property.name]),
        ),
        optional: property.optional,
        ...(property.defaultValue && defaultOf(this.program, property)),
        ...(holdsSecret(this.program, property) && { secret: true as const }),
        visibility: [...getVisibilityForClass(this.program, property, lifecycle)].map(
          (member) => member.name,
        ),
        source: property,
      });
    }
    return properties;
  }

  /**
   * Like `reference`, but for a request or response body, from which some properties are left out
   * at any depth: ones that travel elsewhere, such as in headers, and ones not visible in this
   * phase. A model that loses properties is declared again in that shape, keeping its name.
   */
  body(type: Type, usage: string[], rule: BodyRule): TypeRef {
    if (type.kind === "Union") {
      const variants = [...type.variants.values()];
      const others = variants.filter((variant) => !isNullType(variant.type));
      if (!type.name && others.length === 1 && others.length < variants.length) {
        return { kind: "nullable", type: this.body(others[0].type, usage, rule) };
      }
      const lost = new Set<ModelProperty>();
      this.#lost(type, rule, lost, new Set());
      if (lost.size > 0) {
        return this.#union(type, usage, { rule, key: this.#shapeKey(rule, lost) });
      }
    }
    if (type.kind !== "Model") return this.reference(type, usage);
    if (isArrayModelType(this.program, type)) {
      const element = () => this.body(type.indexer.value, usage, rule);
      return this.#container(type, "array", element);
    }
    if (isPlainRecord(this.program, type)) {
      const value = () => this.body(type.indexer!.value, usage, rule);
      return this.#container(type, "record", value);
    }

    // The HTTP library describes a body with parts removed as an unnamed copy of the model.
    const model = type.name ? type : this.#effective(type, rule);
    const lost = new Set<ModelProperty>();
    this.#lost(model, rule, lost, new Set());
    if (lost.size === 0) return this.reference(model, usage);
    const omitted = [...walkPropertiesInherited(model)]
      .filter((property) => rule.omits(property))
      .map((property) => property.name);
    // A copy still has its base's properties, so it cannot hide one that the base keeps.
    const kept = [...model.properties.values()].find(
      (property) => rule.omits(property) && this.#baseKeeps(model, property.name, rule),
    );
    if (kept) {
      return this.#unsupported(kept, "property hidden in a body where a base model shows it");
    }

    // A discriminated hierarchy is copied whole: what one of its models loses, they all report.
    return this.#declare(model, this.#shapeKey(rule, lost), (id) => {
      const name = model.name || undefined;
      const base = model.baseModel && this.body(model.baseModel, usage, rule);
      const extra = this.#additionalValue(model);
      const extraEncoding = extra && typeEncoding(this.program, extra);
      const extraConstraints = extra ? heldConstraints(this.program, extra, true) : [];
      const discriminator = this.#discriminator(model);
      const declaration: TypeDeclaration = {
        ...this.#base(id, model, name, model.namespace, usage),
        kind: "model",
        ...this.#title(model),
        ...(base?.kind === "named" && { base: base.id }),
        ...(discriminator && { discriminator: discriminator.propertyName }),
        properties: this.properties(model, this.#path(name, usage), rule),
        ...(extra && {
          additionalProperties: this.at(model, () => this.body(extra, [...usage, "value"], rule)),
        }),
        ...(extraEncoding && { additionalEncoding: extraEncoding }),
        ...(extraConstraints.length > 0 && { additionalConstraints: extraConstraints }),
        isError: isErrorModel(this.program, model),
        omitted,
        ...(rule.phase && { phase: rule.phase }),
      };
      if (this.isPolymorphic(model)) {
        for (const derived of derivedFrom(model)) this.body(derived, usage, rule);
      }
      return declaration;
    });
  }

  /** True when the copy of a base model would have the property. */
  #baseKeeps(model: Model, name: string, rule: BodyRule): boolean {
    for (let base = model.baseModel; base; base = base.baseModel) {
      const property = base.properties.get(name);
      if (property && !rule.omits(property)) return true;
    }
    return false;
  }

  /** Tells apart the body shapes of one type. */
  #shapeKey(rule: BodyRule, lost: Set<ModelProperty>): string {
    return `body:${rule.phase}:${[...lost].map((p) => this.#propertyKey(p)).sort()}`;
  }

  /** The type of the properties a model does not name, from itself or a dictionary it extends. */
  #additionalValue(model: Model): Type | undefined {
    const base = model.baseModel;
    const fromBase = base && isPlainRecord(this.program, base) ? base.indexer!.value : undefined;
    return model.indexer?.value ?? fromBase;
  }

  #title(model: Model): { title?: string } {
    const title = getSummary(this.program, model);
    return title ? { title } : {};
  }

  /**
   * The `@discriminator` of a model that other models are told apart by. A model that none derives
   * from, and that declares the property itself, is an ordinary model holding it.
   */
  #discriminator(model: Model) {
    const found = getDiscriminator(this.program, model);
    const alone =
      found &&
      derivedFrom(model).length === 0 &&
      [...walkPropertiesInherited(model)].some((property) => property.name === found.propertyName);
    return alone ? undefined : found;
  }

  /** True for a model in a `@discriminator` hierarchy. */
  isPolymorphic(model: Model): boolean {
    for (let current: Model | undefined = model; current; current = current.baseModel) {
      if (this.#discriminator(current)) return true;
    }
    return false;
  }

  /** Finds the properties the model, or a model inside it, would lose. */
  #lost(type: Type, rule: BodyRule, lost: Set<ModelProperty>, seen: Set<Type>): void {
    if (seen.has(type)) return;
    if (type.kind === "Union") {
      seen.add(type);
      for (const variant of type.variants.values()) this.#lost(variant.type, rule, lost, seen);
    }
    if (type.kind !== "Model") return;
    seen.add(type);
    if (type.indexer) this.#lost(type.indexer.value, rule, lost, seen);
    if (type.baseModel) this.#lost(type.baseModel, rule, lost, seen);
    if (this.isPolymorphic(type)) {
      for (const derived of derivedFrom(type)) this.#lost(derived, rule, lost, seen);
    }
    for (const property of type.properties.values()) {
      if (rule.omits(property)) lost.add(property);
      else this.#lost(property.type, rule, lost, seen);
    }
  }

  #propertyKey(property: ModelProperty): number {
    let key = this.#propertyKeys.get(property);
    if (key === undefined) this.#propertyKeys.set(property, (key = this.#propertyKeys.size));
    return key;
  }

  #enum(type: Enum, usage: string[]): TypeRef {
    return this.#declare(type, "", (id) => ({
      ...this.#base(id, type, type.name, type.namespace, usage),
      kind: "enum",
      members: [...type.members.values()].map((member) => ({
        ...documentation(this.program, member),
        name: member.name,
        value: member.value ?? member.name,
        source: member,
      })),
    }));
  }

  #model(model: Model, usage: string[]): TypeRef {
    // `Item[]`, `Array<Item>` and `model Items is Array<Item>` are all just arrays.
    if (isArrayModelType(this.program, model)) {
      const element = () => this.reference(model.indexer.value, usage);
      return this.#container(model, "array", element);
    }
    // A record with nothing else declared is a dictionary.
    if (isPlainRecord(this.program, model)) {
      const value = () => this.reference(model.indexer!.value, usage);
      return this.#container(model, "record", value);
    }

    return this.#declare(model, "", (id) => {
      // Extending a dictionary adds additional properties rather than a base type.
      const base = model.baseModel;
      const recordBase = base && isPlainRecord(this.program, base);
      const extra = this.#additionalValue(model);
      const discriminator = this.#discriminator(model);
      const baseRef = base && !recordBase ? this.reference(base, usage) : undefined;
      const name = model.name || undefined;
      const extraEncoding = extra && typeEncoding(this.program, extra);
      const extraConstraints = extra ? heldConstraints(this.program, extra, true) : [];
      const declaration: TypeDeclaration = {
        ...this.#base(id, model, name, model.namespace, usage),
        kind: "model",
        ...this.#title(model),
        ...(baseRef?.kind === "named" && { base: baseRef.id }),
        properties: this.properties(model, this.#path(this.#instanceName(model, name), usage)),
        ...(extra && {
          additionalProperties: this.at(model, () => this.reference(extra, [...usage, "value"])),
        }),
        ...(extraEncoding && { additionalEncoding: extraEncoding }),
        ...(extraConstraints.length > 0 && { additionalConstraints: extraConstraints }),
        ...(discriminator && { discriminator: discriminator.propertyName }),
        isError: isErrorModel(this.program, model),
      };
      // Derived models travel wherever this one does, even if nothing else names them.
      if (discriminator) {
        const include = (type: Model) => {
          for (const derived of derivedFrom(type)) {
            this.reference(derived, usage);
            include(derived);
          }
        };
        include(model);
      }
      return declaration;
    });
  }

  /** A union, or with `shape` the copy of it whose cases leave out what a body hides. */
  #union(union: Union, usage: string[], shape?: { rule: BodyRule; key: string }): TypeRef {
    const variants = [...union.variants.values()].filter((variant) => !isNeverType(variant.type));
    const nonNull = variants.filter((variant) => !isNullType(variant.type));
    const nullable = nonNull.length < variants.length;
    if (nullable && nonNull.length === 0) return { kind: "null" };
    // `T | null` is a nullable T, not a union.
    if (nullable && nonNull.length === 1 && !union.name) {
      return { kind: "nullable", type: this.reference(nonNull[0].type, usage) };
    }

    const [discriminated] = getDiscriminatedUnion(this.program, union);
    const flat = !discriminated && this.#flatChoices(nonNull);
    const path = (name: string | undefined, index: number) => [
      ...this.#path(union.name, usage),
      name ?? `variant${index + 1}`,
    ];
    const reference = this.#declare(union, shape?.key ?? "", (id) => ({
      ...this.#base(id, union, union.name, union.namespace, usage),
      kind: "union",
      ...(shape && { omitted: [], ...(shape.rule.phase && { phase: shape.rule.phase }) }),
      ...(discriminated && {
        discriminator: {
          property: discriminated.options.discriminatorPropertyName,
          envelope: discriminated.options.envelope,
          envelopeProperty: discriminated.options.envelopePropertyName,
        },
      }),
      variants:
        flat ||
        nonNull.map((variant, index) => {
          const name = typeof variant.name === "string" ? variant.name : undefined;
          return {
            ...documentation(this.program, variant),
            name,
            source: variant,
            type: shape
              ? this.body(variant.type, path(name, index), shape.rule)
              : this.reference(variant.type, path(name, index)),
          };
        }),
    }));
    return nullable ? { kind: "nullable", type: reference } : reference;
  }

  /**
   * The values of a union that holds other unions or enums beside more of its own, such as
   * `union State { "Moving", Done, string }`, as if all were written in it. They must be all
   * strings, with or without `string`, or all whole numbers. Undefined for any other union, for
   * one that holds no union or enum, and for one with a single case.
   */
  #flatChoices(variants: UnionVariant[]): VariantModel[] | undefined {
    const found: VariantModel[] = [];
    /** Values already taken: the first to name one wins. */
    const taken = new Set<string | number>();
    const seen = new Set<Type>();
    let text = false;
    let nested = false;
    const add = (source: Type, name: string | undefined, value: string | number) => {
      if (taken.has(value)) return;
      taken.add(value);
      found.push({
        ...documentation(this.program, source),
        name,
        type: { kind: "literal", value },
        source,
      });
    };
    const walk = (variants: UnionVariant[]): boolean =>
      variants.every((variant) => {
        const { type } = variant;
        const name = typeof variant.name === "string" ? variant.name : undefined;
        if (type.kind === "String" || type.kind === "Number") {
          add(variant, name, type.value);
        } else if (type.kind === "Scalar" && type.name === "string" && isBuiltin(type)) {
          if (!text) found.push({ name, type: { kind: "scalar", name: "string" } });
          text = true;
        } else if (type.kind === "Enum") {
          nested = true;
          for (const member of type.members.values()) {
            add(member, member.name, member.value ?? member.name);
          }
        } else if (type.kind === "Union" && !getDiscriminatedUnion(this.program, type)[0]) {
          nested = true;
          if (seen.has(type)) return true;
          seen.add(type);
          // A case that is `null` is not flattened, as it would be lost.
          return walk([...type.variants.values()]);
        } else {
          return false;
        }
        return true;
      });
    if (variants.length < 2 || !walk(variants) || !nested) return undefined;
    const values = [...taken];
    const strings = values.every((value) => typeof value === "string");
    const numbers = !text && values.every((value) => Number.isSafeInteger(value));
    return values.length > 0 && (strings || numbers) ? found : undefined;
  }

  #scalar(scalar: Scalar, usage: string[]): TypeRef {
    if (isBuiltin(scalar)) return { kind: "scalar", name: scalar.name };

    return this.#declare(scalar, "", (id) => {
      let builtin = scalar.baseScalar;
      while (builtin && !isBuiltin(builtin)) builtin = builtin.baseScalar;
      return {
        ...this.#base(id, scalar, scalar.name, scalar.namespace, usage),
        kind: "scalar",
        ...(scalar.baseScalar && { base: this.reference(scalar.baseScalar, usage) }),
        builtin: builtin?.name,
      };
    });
  }

  /** Names a template instance with its arguments, so inline types inside instances differ. */
  #instanceName(type: Model, name: string | undefined): string | undefined {
    if (!name || !isTemplateInstance(type)) return name;
    const args = type.templateMapper?.args ?? [];
    return [
      name,
      ...args.map((argument) =>
        argument.entityKind === "Type" && "name" in argument ? String(argument.name ?? "") : "",
      ),
    ].join("-");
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
      ...exampleOf(this.program, type as Model | Scalar | Enum | Union),
      id,
      name: getFriendlyName(this.program, type) ?? name,
      ...(getFriendlyName(this.program, type) !== undefined && { friendlyName: true }),
      namespace: namespacePath(namespace),
      ...(this.#version && { version: this.#version }),
      templateArguments: args.map((argument) => this.#templateArgument(argument, usage)),
      usage,
      source: type,
    };
  }

  #templateArgument(argument: Type | Value | IndeterminateEntity, usage: string[]) {
    if (argument.entityKind === "Type") return this.reference(argument, usage);
    if (argument.entityKind === "Indeterminate") return this.reference(argument.type, usage);
    return {
      kind: "value" as const,
      // A number too large to hold exactly names the instance by its text.
      value:
        argument.valueKind === "NumericValue" && argument.value.asNumber() === null
          ? argument.value.toString()
          : serializeValueAsJson(this.program, argument, argument.type),
    };
  }

  /** Returns the existing declaration for a type, or builds it. Safe for recursive types. */
  #declare(type: Type, variant: string, build: (id: TypeId) => TypeDeclaration): TypeRef {
    let variants = this.#ids.get(type);
    if (!variants) this.#ids.set(type, (variants = new Map()));
    const existing = variants.get(variant);
    if (existing) return { kind: "named", id: existing };

    const id = `t${++this.#count}`;
    variants.set(variant, id);
    // Hold the place so the table lists types in the order first used.
    this.types.set(id, undefined as unknown as TypeDeclaration);
    // A declared type is written by its name, so what it holds may lead back to the list that led to it.
    const outer = this.#holding;
    this.#holding = new Set();
    try {
      this.types.set(id, build(id));
    } finally {
      this.#holding = outer;
    }
    return { kind: "named", id };
  }

  /**
   * The derived models of a discriminated merge-patch model, as patches of their own. TypeSpec
   * patches the base only, so each model that derives from it, at any depth, is declared again
   * with its own properties absent, set or cleared, and the patch of its base as its base.
   */
  patchDerived(root: ModelDeclaration, replaced = false): void {
    if (this.#patched.has(root.id)) return;
    this.#patched.add(root.id);
    // What an array holds is replaced whole, so its models are copied with what a create shows.
    const shown = replaced ? Visibility.Create : Visibility.Update;
    const suffix = /MergePatch\w*$/.exec(root.name ?? "")?.[0] ?? "MergePatch";
    const copy = (model: Model, parent: ModelDeclaration, usage: string[]) => {
      const ref = this.reference(model, usage);
      const original = ref.kind === "named" ? this.types.get(ref.id) : undefined;
      if (original?.kind !== "model") return;
      const id = `t${++this.#count}`;
      const declaration: ModelDeclaration = {
        ...original,
        id,
        name: `${original.name}${suffix}`,
        base: parent.id,
        ...(!replaced && { patch: true }),
        // What TypeSpec leaves out of a patch, such as a read-only property, is left out here.
        properties: original.properties
          .filter((property) => isVisible(this.program, property.source as ModelProperty, shown))
          .map((property) => {
            if (replaced) {
              this.#refuseHeldModel(property);
              return property;
            }
            // The discriminator names the case, and is not patched.
            if (property.type.kind === "literal" || property.type.kind === "enumMember") {
              return property;
            }
            const held = this.#patchable(property);
            if (!held) return property;
            // A property that was optional can be cleared, as TypeSpec patches a model.
            return {
              ...property,
              optional: true,
              type:
                property.optional && property.type.kind !== "nullable"
                  ? { kind: "nullable", type: property.type }
                  : property.type,
            };
          }),
      };
      this.types.set(id, declaration);
      for (const derived of derivedFrom(model)) copy(derived, declaration, usage);
    };
    for (const derived of derivedFrom(root.source as Model)) {
      copy(derived, root, [root.name ?? "Patch"]);
    }
  }

  /**
   * A derived model in a list holds what it holds in a response, where TypeSpec copies what the
   * base holds for a create. So a model or union of models it holds is reported.
   */
  #refuseHeldModel(property: PropertyModel): void {
    let type: TypeRef = property.type;
    while (type.kind === "nullable" || type.kind === "array" || type.kind === "record") {
      type = type.kind === "array" ? type.element : type.kind === "record" ? type.value : type.type;
    }
    if (type.kind !== "named") return;
    const holdsModel = (declaration: TypeDeclaration | undefined): boolean =>
      declaration?.kind === "model" ||
      (declaration?.kind === "union" &&
        declaration.variants.some(
          (variant) => variant.type.kind === "named" && holdsModel(this.types.get(variant.type.id)),
        ));
    if (!holdsModel(this.types.get(type.id))) return;
    reportDiagnostic(this.program, {
      code: "unsupported-type",
      format: {
        kind: "property holding a model in a derived model of a list in a merge-patch body",
      },
      target: property.source,
    });
  }

  /** True when a property of a derived model can be patched as it stands. */
  #patchable(property: PropertyModel): boolean {
    let type: TypeRef = property.type;
    while (type.kind === "nullable") type = type.type;
    if (type.kind === "array" || type.kind === "record" || type.kind === "scalar") return true;
    if (type.kind !== "named") return true;
    const found = this.types.get(type.id);
    // Literals and scalars are replaced whole; a model would have to be patched in place.
    const holdsModel = (declaration: TypeDeclaration | undefined): boolean =>
      declaration?.kind === "model" ||
      (declaration?.kind === "union" &&
        declaration.variants.some(
          (variant) => variant.type.kind === "named" && holdsModel(this.types.get(variant.type.id)),
        ));
    if (holdsModel(found)) {
      reportDiagnostic(this.program, {
        code: "unsupported-type",
        format: { kind: "property holding a model in a derived model of a merge-patch body" },
        target: property.source,
      });
      return false;
    }
    return true;
  }

  #unsupported(type: Type, what: string): TypeRef {
    reportDiagnostic(this.program, {
      code: "unsupported-type",
      format: { kind: what },
      // Built-in types such as `void` are written nowhere, so what uses them is shown.
      target: "node" in type && type.node ? type : (this.#site ?? type),
    });
    return { kind: "unknown", refused: true };
  }
}
