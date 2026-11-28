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

// Beyond this, made-up data stops growing; an `@example` may go further.
const sampleDepth = 4;
const exampleDepth = 32;

interface Place {
  /** Used to write types. */
  target: Type;
  /** Models being built around this value, to stop recursive types. */
  inside: ReadonlySet<TypeId>;
  depth: number;
  indent: string;
  /** Inside a union case, where every collection is an array. */
  arrays?: boolean;
  constraints?: Constraints;
}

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
  const zone = /(Z|[+-](0\d|1[0-3]):[0-5]\d)$/.exec(time ?? "");
  return Boolean(zone) && isDate(date) && clock.test(time.slice(0, -zone![0].length));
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
      return JSON.stringify(sample.name);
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
        return `new global::System.Uri(${stringLiteral(text ?? "https://example.com/")}, global::System.UriKind.RelativeOrAbsolute)`;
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
  ): string | undefined {
    const name = named(type.id);
    const shape = shapeOf(type, names.types.get(type.id)!.name);
    if (!shape) return undefined;
    if (shape.kind !== "union") {
      let wanted: string | number | undefined;
      if (sample?.kind === "string") wanted = sample.value;
      if (sample?.kind === "number") wanted = Number(sample.text);
      if (sample?.kind === "member" && type.kind === "enum") {
        wanted = type.members.find((member) => member.name === sample.name)?.value;
      }
      const member =
        memberFor(shape, wanted) ??
        (sample?.kind === "member"
          ? shape.choices.find((c) => c.name === sample.name)?.name
          : undefined);
      if (member) return `${name}.${member}`;
      if (shape.kind === "open" && typeof wanted === "string") {
        return `${name}.From(${stringLiteral(wanted)})`;
      }
      return shape.choices[0] && `${name}.${shape.choices[0].name}`;
    }
    if (type.kind !== "union") return undefined;
    // The case the example fits comes first.
    const matching = sample ? type.variants.filter((v) => fits(v.type, sample)) : [];
    for (const variant of [...matching, ...type.variants]) {
      const found = value(variant.type, matching.includes(variant) ? sample : undefined, {
        ...place,
        arrays: true,
      });
      if (found !== undefined) return `new ${name}(${found})`;
    }
    return undefined;
  }

  function object(
    declared: ModelDeclaration,
    sample: Sample | undefined,
    place: Place,
  ): string | undefined {
    const given = new Map(sample?.kind === "object" ? sample.properties : []);
    let declaration = declared;
    const root = hierarchy.root(declared);
    if (root) {
      const tag = given.get(root.discriminator!);
      const tagged = tag?.kind === "string" ? tag.value : undefined;
      const concrete = [declared, ...hierarchy.descendants(declared)].filter(
        (type) => type !== root && discriminatorValue(model, type, root.discriminator!),
      );
      const chosen =
        concrete.find((type) => discriminatorValue(model, type, root.discriminator!) === tagged) ??
        concrete[0];
      if (!chosen) return undefined;
      declaration = chosen;
    }
    if (declaration.patch) return `new ${named(declaration.id)}()`;
    // Made-up data does not nest a model inside itself.
    if (!sample && (place.inside.has(declaration.id) || place.depth >= sampleDepth)) {
      return undefined;
    }

    const inner = `${place.indent}    `;
    const lines = properties(declaration).flatMap(({ owner, property, required }) => {
      // The serializer writes the discriminator, and a constant is already set.
      if (property.name === root?.discriminator || (isConstant(property) && !required)) return [];
      const example = given.get(property.name) ?? property.example;
      // What may be left out is, unless there is an example of it.
      if (!required && property.optional && !example) return [];
      const found = value(property.type, example, {
        target: property.source,
        inside: new Set([...place.inside, declaration.id]),
        depth: place.depth + 1,
        indent: inner,
        constraints: property.constraints,
      });
      if (found === undefined && !required) return [];
      const member = names.members.get(owner)!.get(property.name)!;
      return [`${inner}${member} = ${found ?? "default!"},`];
    });
    const created = `new ${named(declaration.id)}`;
    return lines.length === 0
      ? `${created}()`
      : `${created}\n${place.indent}{\n${lines.join("\n")}\n${place.indent}}`;
  }

  /** The C# for a value, or undefined when none can be made, as in an endless type. */
  function value(ref: TypeRef, sample: Sample | undefined, place: Place): string | undefined {
    if (place.depth > exampleDepth) return undefined;
    const inner = `${place.indent}    `;
    const nested = { ...place, depth: place.depth + 1, indent: inner, constraints: undefined };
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
        return choice(type, { kind: "member", name: ref.member }, place);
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
        const made = given ?? (place.depth < sampleDepth ? Array(count).fill(undefined) : []);
        const items = made.flatMap((item) => value(ref.element, item, nested) ?? []);
        if (items.length === 0) return `new ${element}[] { }`;
        return `new ${element}[]\n${place.indent}{\n${items.map((item) => `${inner}${item},`).join("\n")}\n${place.indent}}`;
      }
      case "record": {
        const held = typeOf(ref.value, place.target, place.arrays);
        if (!held) return undefined;
        const created = `new global::System.Collections.Generic.Dictionary<string, ${held}>`;
        const given: [string, Sample | undefined][] =
          sample?.kind === "object"
            ? sample.properties
            : place.depth < sampleDepth
              ? [["key", undefined]]
              : [];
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
        const example = sample ?? type.example;
        if (type.kind === "model") return object(type, example, place);
        return choice(type, example, place);
      }
      default:
        return undefined;
    }
  }

  return {
    fits,
    /** The C# for a value of a type, indented to follow `indent`. */
    value(
      ref: TypeRef,
      sample: Sample | undefined,
      place: { target: Type; indent: string; constraints?: Constraints },
    ): string | undefined {
      return value(ref, sample, { ...place, inside: new Set(), depth: 0 });
    },
  };
}
