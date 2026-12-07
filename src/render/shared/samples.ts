// C# that builds sample data for mock stubs, from an `@example` where there is one.
import type { Type } from "@typespec/compiler";
import type {
  ApiModel,
  Constraints,
  ModelDeclaration,
  PropertyModel,
  Sample,
  TypeDeclaration,
  TypeId,
  TypeRef,
} from "../../model/types.js";
import type { Names } from "../../naming/names.js";
import { memberFor, shapeOf } from "./choices.js";
import { discriminatorValue, lineage } from "./hierarchy.js";
import { mapScalar, numberLiteral } from "./scalars.js";
import type { TypeText } from "./services.js";
import { stringLiteral } from "./writer.js";

interface Place {
  /** Used to write types. */
  target: Type;
  /** Only models ranked below this may be made up here, so that made-up data ends. */
  below: number;
  /** Unions being made around this value, as a union can hold itself. */
  unions: ReadonlySet<TypeId>;
  indent: string;
  /** Inside a union case, where every collection is an array. */
  arrays?: boolean;
  constraints?: Constraints;
}

/** Writes the C# for a value of a type. */
type Writer = (ref: TypeRef, sample: Sample | undefined, place: Place) => string | undefined;

const invariant = "global::System.Globalization.CultureInfo.InvariantCulture";

/** True when the text is a date that .NET can read. */
function isDate(text: string): boolean {
  const date = new Date(`${text}T00:00:00Z`);
  return /^\d{4}-\d\d-\d\d$/.test(text) && !text.startsWith("0000") && !Number.isNaN(date.getTime())
    ? date.toISOString().startsWith(text)
    : false;
}

const clock = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,7})?)?$/;

function isInstant(text: string): boolean {
  const [date, time] = text.split("T");
  const zone = /(Z|[+-]((0\d|1[0-3]):[0-5]\d|14:00))$/.exec(time ?? "");
  if (!zone || !isDate(date) || !clock.test(time.slice(0, -zone[0].length))) return false;
  // The same moment in UTC must be in the years .NET has.
  const year = new Date(text).getUTCFullYear();
  return year >= 1 && year <= 9999;
}

/** True when the text is certain to be read as a URL: a plain relative or host-based one. */
function isUrl(text: string): boolean {
  if (/^[a-z][a-z\d+.-]*:/i.test(text)) {
    return (
      /^[a-z][a-z\d+.-]*:\/\/[a-z\d.-]+(:\d{1,5})?([/?#]\S*)?$/i.test(text) && URL.canParse(text)
    );
  }
  return !text.startsWith("//") && /^[\w\-.~/?#=&%+@!$'()*,;]*$/.test(text);
}

// Weeks cannot be read, and very large parts overflow.
const isDuration = (text: string) =>
  /^-?P(?=.)(\d{1,3}Y)?(\d{1,4}M)?(\d{1,5}D)?(T(?=\d)(\d{1,6}H)?(\d{1,8}M)?(\d{1,9}(\.\d{1,7})?S)?)?$/.test(
    text,
  );

/** Made-up text that meets a length and the formats that are checked. */
function sampleText({ format, minLength, maxLength }: Constraints = {}): string {
  if (format === "uuid") return "00000000-0000-0000-0000-000000000000";
  if (format === "email") return "user@example.com";
  let text = "string";
  const shortest = Math.min(minLength ?? 0, 1000);
  while (text.length < shortest) text += "string";
  const longest = maxLength ?? Math.max(shortest, 6);
  return text.slice(0, Math.max(shortest, Math.min(longest, text.length)));
}

/** JSON text of a sample, for values the spec leaves untyped. */
function jsonText(sample: Sample): string {
  switch (sample.kind) {
    case "string":
      return JSON.stringify(sample.value);
    case "member":
      return JSON.stringify(sample.value ?? sample.name);
    case "number":
      return sample.text;
    case "boolean":
      return String(sample.value);
    case "null":
      return "null";
    case "array":
      return `[${sample.items.map(jsonText).join(",")}]`;
    case "object":
      return `{${sample.properties.map(([name, value]) => `${JSON.stringify(name)}:${jsonText(value)}`).join(",")}}`;
  }
}

export function sampleWriter(model: ApiModel, names: Names, typeOf: TypeText) {
  const hierarchy = lineage(model);

  const named = (id: TypeId) => {
    const name = names.types.get(id)!;
    return `global::${name.namespace}.${name.name}`;
  };

  const isConstant = ({ type }: PropertyModel) =>
    type.kind === "literal" || type.kind === "enumMember";

  /**
   * A model's properties and those it inherits, furthest base first, each name once. `required` is
   * set when C# requires a value, which an override does whenever what it overrides does.
   */
  function properties(declaration: ModelDeclaration) {
    const found = new Map<string, { owner: TypeId; property: PropertyModel; required: boolean }>();
    for (const type of [...hierarchy.ancestors(declaration).reverse(), declaration]) {
      for (const property of type.properties) {
        const required =
          found.get(property.name)?.required || (!property.optional && !isConstant(property));
        found.set(property.name, { owner: type.id, property, required });
      }
    }
    return [...found.values()];
  }

  function scalar(name: string, sample: Sample | undefined, place: Place): string | undefined {
    const type = mapScalar(name)?.type;
    if (!type) return undefined;
    const text = sample?.kind === "string" ? sample.value : undefined;
    const parsed = (valid: (value: string) => boolean, fallback: string) =>
      stringLiteral(text !== undefined && valid(text) ? text : fallback);
    switch (type) {
      case "string":
        return stringLiteral(text ?? sampleText(place.constraints));
      case "bool":
        return String(sample?.kind === "boolean" ? sample.value : true);
      case "byte[]":
        return `global::System.Text.Encoding.UTF8.GetBytes(${stringLiteral(text ?? "sample")})`;
      case "Uri":
        return `new global::System.Uri(${parsed(isUrl, "https://example.com/")}, global::System.UriKind.RelativeOrAbsolute)`;
      case "DateTimeOffset":
        return `global::System.DateTimeOffset.Parse(${parsed(isInstant, "2025-01-01T00:00:00Z")}, ${invariant})`;
      case "DateOnly":
        return `global::System.DateOnly.Parse(${parsed(isDate, "2025-01-01")}, ${invariant})`;
      case "TimeOnly":
        return `global::System.TimeOnly.Parse(${parsed((value) => clock.test(value), "12:00:00")}, ${invariant})`;
      case "TimeSpan":
        return `global::System.Xml.XmlConvert.ToTimeSpan(${parsed(isDuration, "PT1H")})`;
      default: {
        const given = sample?.kind === "number" ? numberLiteral(sample.text, name) : undefined;
        const { minValue, maxValue, minValueExclusive } = place.constraints ?? {};
        const above = /^-?\d+$/.test(minValueExclusive ?? "")
          ? String(BigInt(minValueExclusive!) + 1n)
          : undefined;
        const below = maxValue?.startsWith("-") ? maxValue : undefined;
        const limit = minValue ?? above ?? below;
        return given ?? (limit && numberLiteral(limit, name)) ?? numberLiteral("0", name);
      }
    }
  }

  /** Whether a sample could be a value of a type, to choose the case of a union. */
  function fits(ref: TypeRef, sample: Sample): boolean {
    switch (ref.kind) {
      case "scalar": {
        const type = mapScalar(ref.name)?.type;
        if (type === "bool") return sample.kind === "boolean";
        const text = type && /^(string|byte\[\]|Uri|Date|Time)/.test(type);
        return sample.kind === (text ? "string" : "number");
      }
      case "literal":
        return (
          (sample.kind === "string" && sample.value === ref.value) ||
          (sample.kind === "number" && Number(sample.text) === ref.value) ||
          (sample.kind === "boolean" && sample.value === ref.value)
        );
      case "array":
        return sample.kind === "array" && sample.items.every((item) => fits(ref.element, item));
      case "record":
        return sample.kind === "object";
      case "nullable":
        return sample.kind === "null" || fits(ref.type, sample);
      case "unknown":
        return true;
      case "named": {
        const type = model.types.get(ref.id)!;
        if (type.kind === "scalar") {
          return Boolean(type.builtin) && fits({ kind: "scalar", name: type.builtin! }, sample);
        }
        if (type.kind === "model") {
          if (sample.kind !== "object") return false;
          const given = new Map(sample.properties);
          const known = [type, ...hierarchy.descendants(type)].flatMap(properties);
          return (
            [...given.keys()].every((name) => known.some((k) => k.property.name === name)) &&
            properties(type).every(
              ({ property }) =>
                property.optional ||
                property.default !== undefined ||
                (given.has(property.name) && fits(property.type, given.get(property.name)!)),
            )
          );
        }
        if (type.kind === "union") {
          return type.variants.some((variant) => fits(variant.type, sample));
        }
        return sample.kind === "member" || sample.kind === "string" || sample.kind === "number";
      }
      default:
        return false;
    }
  }

  function choice(
    type: TypeDeclaration,
    sample: Sample | undefined,
    place: Place,
    value: Writer,
  ): string | undefined {
    const name = named(type.id);
    const shape = shapeOf(type, names.types.get(type.id)!.name);
    if (!shape) return undefined;
    if (shape.kind !== "union") {
      let wanted: string | number | undefined;
      if (sample?.kind === "string") wanted = sample.value;
      if (sample?.kind === "number") wanted = Number(sample.text);
      if (sample?.kind === "member") wanted = sample.value ?? sample.name;
      const member = memberFor(shape, wanted);
      if (member) return `${name}.${member}`;
      if (shape.kind === "open" && typeof wanted === "string") {
        return `${name}.From(${stringLiteral(wanted)})`;
      }
      return shape.choices[0] && `${name}.${shape.choices[0].name}`;
    }
    if (type.kind !== "union" || place.unions.has(type.id)) return undefined;
    const unions = new Set([...place.unions, type.id]);
    // The case the example fits comes first.
    const matching = sample ? type.variants.filter((v) => fits(v.type, sample)) : [];
    for (const variant of [...matching, ...type.variants]) {
      const found = value(variant.type, matching.includes(variant) ? sample : undefined, {
        ...place,
        unions,
        arrays: true,
      });
      if (found !== undefined) return `new ${name}(${found})`;
    }
    return undefined;
  }

  /** What a model gives a discriminator, itself or through a base. */
  function effective(declaration: ModelDeclaration, property: string): string | undefined {
    for (const type of [declaration, ...hierarchy.ancestors(declaration)]) {
      const value = discriminatorValue(model, type, property);
      if (value) return value;
    }
    return undefined;
  }

  /** The models a model of this type may be: itself, or those its discriminator can name. */
  function concrete(declared: ModelDeclaration): ModelDeclaration[] {
    const root = hierarchy.root(declared);
    if (!root) return [declared];
    return [declared, ...hierarchy.descendants(declared)].filter(
      (type) =>
        type !== root &&
        // A model that others are told apart from by a discriminator of its own is abstract.
        !(type.discriminator && hierarchy.descendants(type).length > 0) &&
        [type, ...hierarchy.ancestors(type)]
          .filter((level) => level.discriminator)
          .every((level) => effective(type, level.discriminator!)),
    );
  }

  /** The one of them an example names with its discriminator. */
  function tagged(declared: ModelDeclaration, tag: Sample | undefined) {
    const property = hierarchy.root(declared)?.discriminator;
    if (!property || !tag) return undefined;
    const wanted =
      tag.kind === "string"
        ? tag.value
        : tag.kind === "member"
          ? (tag.value ?? tag.name)
          : undefined;
    return concrete(declared).find((type) => effective(type, property) === String(wanted));
  }

  /**
   * The order in which models can be made up: each after those it requires and, unless the spec
   * goes round in a circle, after all it holds. A model that must contain itself has no place.
   */
  function rankModels(): Map<TypeId, number> {
    const models = [...model.types.values()].filter((type) => type.kind === "model");
    const ranks = new Map<TypeId, number>();

    function buildable(ref: TypeRef, seen: Set<TypeId>): boolean {
      if (ref.kind !== "named") return true;
      const type = model.types.get(ref.id)!;
      if (type.kind === "model") return concrete(type).some((found) => ranks.has(found.id));
      if (type.kind !== "union" || shapeOf(type, "")?.kind !== "union") return true;
      if (seen.has(type.id)) return false;
      const inner = new Set([...seen, type.id]);
      return type.variants.some((variant) => buildable(variant.type, inner));
    }

    function held(ref: TypeRef, found: Set<TypeId>, seen: Set<TypeId>): void {
      if (ref.kind === "nullable") held(ref.type, found, seen);
      if (ref.kind === "array") held(ref.element, found, seen);
      if (ref.kind === "record") held(ref.value, found, seen);
      if (ref.kind !== "named" || seen.has(ref.id)) return;
      seen.add(ref.id);
      const type = model.types.get(ref.id)!;
      if (type.kind === "model") for (const each of concrete(type)) found.add(each.id);
      if (type.kind === "union") for (const each of type.variants) held(each.type, found, seen);
    }

    const waiting = new Map(
      models.map((declaration) => {
        const found = new Set<TypeId>();
        for (const { property } of properties(declaration)) {
          held(property.type, found, new Set());
        }
        return [declaration, found];
      }),
    );
    while (waiting.size > 0) {
      let best: ModelDeclaration | undefined;
      let fewest = Infinity;
      for (const [declaration, holds] of waiting) {
        const ready = properties(declaration).every(
          ({ property, required }) => !required || buildable(property.type, new Set()),
        );
        if (!ready) continue;
        const missing = [...holds].filter((id) => !ranks.has(id)).length;
        if (missing < fewest) [best, fewest] = [declaration, missing];
        if (missing === 0) break;
      }
      if (!best) break;
      ranks.set(best.id, ranks.size);
      waiting.delete(best);
    }
    return ranks;
  }

  const ranks = rankModels();

  /** The body of an object, or undefined when something it requires cannot be made. */
  function initializer(
    declaration: ModelDeclaration,
    sample: Sample | undefined,
    place: Place,
    value: Writer,
  ): string | undefined {
    const given = new Map(sample?.kind === "object" ? sample.properties : []);
    // Each level of a hierarchy has its discriminator written by the serializer.
    const discriminators = new Set(
      [declaration, ...hierarchy.ancestors(declaration)].flatMap((type) =>
        type.discriminator ? [type.discriminator] : [],
      ),
    );
    const inner = `${place.indent}    `;
    const lines: string[] = [];
    for (const { owner, property, required } of properties(declaration)) {
      // The serializer writes the discriminator, and a constant is already set.
      if (discriminators.has(property.name) || (isConstant(property) && !required)) continue;
      const example = given.get(property.name) ?? property.example;
      // What may be left out is, unless there is an example of it.
      if (!required && property.optional && !example) continue;
      const found = value(property.type, example, {
        target: property.source,
        below: place.below,
        unions: new Set(),
        indent: inner,
        constraints: property.constraints,
      });
      if (found === undefined) {
        if (required) return undefined;
        continue;
      }
      lines.push(`${inner}${names.members.get(owner)!.get(property.name)!} = ${found},`);
    }
    const created = `new ${named(declaration.id)}`;
    return lines.length === 0
      ? `${created}()`
      : `${created}\n${place.indent}{\n${lines.join("\n")}\n${place.indent}}`;
  }

  /**
   * Writes the data of one class. Each model that is made up gets a method of its own, so that
   * it is written once however often it is used. `reserved` holds names the class already has.
   */
  function forClass(reserved: string[]) {
    const factories = new Map<TypeId, { name: string; code: string }>();
    const used = new Set(reserved);

    /** A call of the method making up a model, which is written when first needed. */
    function factory(declaration: ModelDeclaration, place: Place): string | undefined {
      const rank = ranks.get(declaration.id);
      if (rank === undefined || rank >= place.below) return undefined;
      let found = factories.get(declaration.id);
      if (!found) {
        const own = {
          ...place,
          target: declaration.source,
          below: rank,
          unions: new Set<TypeId>(),
          indent: "        ",
          arrays: false,
        };
        const code = initializer(declaration, declaration.example, own, value);
        if (code === undefined) return undefined;
        const wanted = `Sample${names.types.get(declaration.id)!.name}`;
        let name = wanted;
        for (let number = 2; used.has(name); number++) name = `${wanted}${number}`;
        used.add(name);
        found = {
          name,
          code: `    private static ${named(declaration.id)} ${name}() =>\n        ${code};`,
        };
        factories.set(declaration.id, found);
      }
      return `${found.name}()`;
    }

    function object(
      declared: ModelDeclaration,
      sample: Sample | undefined,
      place: Place,
    ): string | undefined {
      // A reference to a model of the spec can carry an example of it.
      const given = sample ?? declared.example;
      const discriminator = hierarchy.root(declared)?.discriminator;
      const tag =
        given?.kind === "object"
          ? given.properties.find(([name]) => name === discriminator)?.[1]
          : undefined;
      const named_ = tagged(declared, tag);
      if (declared.patch) return `new ${named(declared.id)}()`;
      if (sample) {
        const declaration = named_ ?? concrete(declared)[0];
        return declaration && initializer(declaration, sample, place, value);
      }
      for (const declaration of named_ ? [named_] : concrete(declared)) {
        const found = factory(declaration, place);
        if (found) return found;
      }
      return undefined;
    }

    /** The C# for a value, or undefined when none can be made, as in an endless type. */
    function value(ref: TypeRef, sample: Sample | undefined, place: Place): string | undefined {
      const inner = `${place.indent}    `;
      const nested = { ...place, indent: inner, constraints: undefined };
      switch (ref.kind) {
        case "scalar":
          return scalar(ref.name, sample, place);
        case "literal": {
          if (typeof ref.value === "string") return stringLiteral(ref.value);
          if (typeof ref.value === "boolean") return String(ref.value);
          const text = ref.text ?? String(ref.value);
          return /^-?\d+$/.test(text) ? `${text}L` : `${text}D`;
        }
        case "enumMember": {
          const type = model.types.get(ref.enum)!;
          return choice(type, { kind: "member", name: ref.member }, place, value);
        }
        case "unknown":
          return `global::System.Text.Json.JsonDocument.Parse(${stringLiteral(sample ? jsonText(sample) : "{}")}).RootElement.Clone()`;
        case "nullable":
          if (sample?.kind === "null") return "null";
          return value(ref.type, sample, place) ?? "null";
        case "array": {
          const element = typeOf(ref.element, place.target, place.arrays);
          if (!element) return undefined;
          const count = Math.min(
            Math.max(place.constraints?.minItems ?? 1, 1),
            place.constraints?.maxItems ?? 10,
            10,
          );
          const given = sample?.kind === "array" ? sample.items : undefined;
          const items = (given ?? Array<undefined>(count).fill(undefined)).flatMap(
            (item) => value(ref.element, item, nested) ?? [],
          );
          if (items.length === 0) return `new ${element}[] { }`;
          return `new ${element}[]\n${place.indent}{\n${items.map((item) => `${inner}${item},`).join("\n")}\n${place.indent}}`;
        }
        case "record": {
          const held = typeOf(ref.value, place.target, place.arrays);
          if (!held) return undefined;
          const created = `new global::System.Collections.Generic.Dictionary<string, ${held}>`;
          const given: [string, Sample | undefined][] =
            sample?.kind === "object" ? sample.properties : [["key", undefined]];
          const entries = given.flatMap(([key, item]) => {
            const found = value(ref.value, item, nested);
            return found === undefined ? [] : [`${inner}[${stringLiteral(key)}] = ${found},`];
          });
          return entries.length === 0
            ? `${created}()`
            : `${created}\n${place.indent}{\n${entries.join("\n")}\n${place.indent}}`;
        }
        case "named": {
          const type = model.types.get(ref.id)!;
          if (type.kind === "scalar") {
            return type.builtin ? scalar(type.builtin, sample ?? type.example, place) : undefined;
          }
          if (type.kind === "model") return object(type, sample, place);
          return choice(type, sample ?? type.example, place, value);
        }
        default:
          return undefined;
      }
    }

    return {
      /** The C# for a value of a type, indented to follow `indent`. */
      value(
        ref: TypeRef,
        sample: Sample | undefined,
        place: { target: Type; indent: string; constraints?: Constraints },
      ): string | undefined {
        return value(ref, sample, { ...place, below: Infinity, unions: new Set() });
      },
      /** The methods the values call. */
      methods: () => [...factories.values()].map((found) => found.code),
      /** Forgets the methods written since this was called, when their caller is not written. */
      checkpoint() {
        const kept = factories.size;
        return () => {
          for (const [id, found] of [...factories].slice(kept)) {
            factories.delete(id);
            used.delete(found.name);
          }
        };
      },
    };
  }

  return { fits, forClass };
}
