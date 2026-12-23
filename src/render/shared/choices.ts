// Enums and unions: types whose value is one of several choices.
import type { Program, Type } from "@typespec/compiler";
import { reportDiagnostic } from "../../lib.js";
import type {
  ApiModel,
  ModelDeclaration,
  TypeDeclaration,
  TypeRef,
  UnionDeclaration,
} from "../../model/types.js";
import { pascalCase } from "../../naming/identifiers.js";
import type { Names } from "../../naming/names.js";
import { lineage } from "./hierarchy.js";
import { csharpFile, docComment, stringLiteral } from "./writer.js";

const json = "global::System.Text.Json";
const attribute = `${json}.Serialization`;

export interface Choice {
  /** C# member name. */
  name: string;
  value: string | number;
  doc?: string;
  /** Set when the name had to be numbered: the name wanted, and the member to report it at. */
  clash?: { name: string; source?: Type };
}

/**
 * How a union or enum is generated: a closed enum, an open set of strings, or a C# union.
 */
export type Shape =
  | { kind: "enum"; numeric: boolean; choices: Choice[] }
  | { kind: "open"; choices: Choice[] }
  | { kind: "union" };

// Names every record struct already has, plus the two this emitter adds to open sets.
const openMembers = [
  "Clone",
  "Deconstruct",
  "EqualityContract",
  "Equals",
  "From",
  "GetHashCode",
  "GetType",
  "PrintMembers",
  "ToString",
  "Value",
];

function choices(
  typeName: string,
  members: { name: string | undefined; value: string | number; doc?: string; source?: Type }[],
  reserved: string[] = [],
): Choice[] {
  const used = new Set<string>(reserved);
  return members.map((member) => {
    let name = pascalCase(member.name ?? String(member.value));
    // A member cannot take its type's name.
    if (name === typeName || reserved.includes(name)) name = `${name}Value`;
    let unique = name;
    for (let number = 2; used.has(unique); number++) unique = `${name}${number}`;
    used.add(unique);
    return {
      name: unique,
      value: member.value,
      ...(member.doc && { doc: member.doc }),
      ...(unique !== name && { clash: { name, source: member.source } }),
    };
  });
}

/** Decides how an enum or union is written, or undefined when it cannot be. */
export function shapeOf(type: TypeDeclaration, typeName: string): Shape | undefined {
  if (type.kind === "enum") {
    const values = type.members.map((member) => member.value);
    const numeric = values.every((value) => Number.isSafeInteger(value));
    const text = values.every((value) => typeof value === "string");
    if (values.length === 0 || new Set(values).size !== values.length || !(numeric || text)) {
      return undefined;
    }
    return { kind: "enum", numeric, choices: choices(typeName, type.members) };
  }
  if (type.kind !== "union") return undefined;
  if (type.discriminator) return { kind: "union" };

  const literals = type.variants.flatMap((variant) =>
    variant.type.kind === "literal" && typeof variant.type.value !== "boolean"
      ? [
          {
            name: variant.name,
            value: variant.type.value,
            doc: variant.doc,
            source: variant.source,
          },
        ]
      : [],
  );
  const others = type.variants.filter((variant) => variant.type.kind !== "literal");
  const text = literals.every((literal) => typeof literal.value === "string");
  const numeric = literals.every((literal) => Number.isSafeInteger(literal.value));
  if (literals.length === type.variants.length && literals.length > 0 && (text || numeric)) {
    return { kind: "enum", numeric, choices: choices(typeName, literals) };
  }
  // `"a" | "b" | string`: known values, with any other allowed.
  const open = others.length === 1 && others[0].type.kind === "scalar" ? others[0].type : undefined;
  if (literals.length > 0 && text && open?.name === "string") {
    return { kind: "open", choices: choices(typeName, literals, openMembers) };
  }
  // Any other mix is a union of the types of its literals, as `"a" | 2 | true` is of text, a whole number and a boolean.
  return { kind: "union" };
}

/** The member of an enum or open set holding a value. */
export function memberFor(shape: Shape | undefined, value: unknown): string | undefined {
  if (!shape || shape.kind === "union") return undefined;
  return shape.choices.find((choice) => choice.value === value)?.name;
}

export interface UnionCase {
  type: string;
  /** The discriminator value, for `@discriminated` unions. */
  tag?: string;
  /** What the case looks like in JSON. */
  kind: "string" | "number" | "boolean" | "array" | "object";
  model?: ModelDeclaration;
  /** What an array holds. */
  element?: Omit<UnionCase, "tag">;
}

/** A \`@discriminated\` union, as a document describes it. */
export interface DiscriminatedUnion {
  /** The union's C# type. */
  type: string;
  /** The union's C# name, which names the schemas of its cases. */
  name: string;
  /** The name of the version a union was read for, each of which has a document of its own. */
  version?: string;
  property: string;
  /** The property holding the value, unless the value is the object itself. */
  envelope?: string;
  cases: { tag: string; type: string }[];
}

export interface ChoiceContext {
  program: Program;
  model: ApiModel;
  names: Names;
  rootNamespace: string;
  /** The C# type of a union case, or undefined when it cannot be a case. */
  caseOf(ref: TypeRef): Omit<UnionCase, "tag"> | undefined;
}

/** Renders one enum or union file, or reports why it cannot be generated. */
export function renderChoice(
  context: ChoiceContext,
  type: TypeDeclaration,
): { path: string; content: string; union?: DiscriminatedUnion } | undefined {
  const name = context.names.types.get(type.id)!;
  const refuse = (what: string) => {
    reportDiagnostic(context.program, {
      code: "unsupported-type",
      format: { kind: what },
      target: type.source,
    });
    return undefined;
  };
  // Said already, of the case itself.
  const refused =
    type.kind === "union" &&
    type.variants.some(({ type }) => type.kind === "unknown" && type.refused);
  if (refused) return undefined;
  const shape = shapeOf(type, name.name);
  if (!shape) return refuse(`${type.kind} with this mix of values`);
  for (const choice of shape.kind === "union" ? [] : shape.choices) {
    if (!choice.clash) continue;
    reportDiagnostic(context.program, {
      code: "name-collision",
      messageId: "rename",
      format: { name: choice.clash.name, used: choice.name },
      target: choice.clash.source ?? type.source,
    });
  }

  const serialization = `global::${context.rootNamespace}.Serialization`;
  const self = `global::${name.namespace}.${name.name}`;
  const obsolete = type.deprecated
    ? [`[global::System.Obsolete(${stringLiteral(type.deprecated)})]`]
    : [];
  const head = [...docComment(type.doc), ...obsolete];
  let lines: string[];
  let documented: DiscriminatedUnion | undefined;

  if (shape.kind === "enum") {
    const converter = shape.numeric ? "NumberEnumConverter" : "StringEnumConverter";
    lines = [
      ...head,
      `[${attribute}.JsonConverter(typeof(${serialization}.${converter}<${self}>))]`,
      `public enum ${name.name}${shape.numeric ? " : long" : ""}`,
      "{",
      shape.choices
        .map((choice) =>
          [
            ...docComment(choice.doc, "    "),
            shape.numeric
              ? `    ${choice.name} = ${choice.value},`
              : `    [${attribute}.JsonStringEnumMemberName(${stringLiteral(String(choice.value))})]\n    ${choice.name},`,
          ].join("\n"),
        )
        .join("\n\n"),
      "}",
    ];
  } else if (shape.kind === "open") {
    lines = [
      ...head,
      `[${attribute}.JsonConverter(typeof(${serialization}.OpenStringConverter<${self}>))]`,
      `public readonly record struct ${name.name}(string Value) : ${serialization}.IOpenString<${self}>`,
      "{",
      ...shape.choices.map(
        (choice) =>
          `${docComment(choice.doc, "    ")
            .map((line) => `${line}\n`)
            .join(
              "",
            )}    public static ${self} ${choice.name} => new(${stringLiteral(String(choice.value))});`,
      ),
      "",
      `    public static ${self} From(string value) => new(value);`,
      "}",
    ];
  } else {
    const union = type as UnionDeclaration;
    const cases: UnionCase[] = [];
    // A literal is a case of the type it is a value of, and several of one type are one case.
    const ofLiteral = new Set<string>();
    for (const variant of union.variants) {
      const found = context.caseOf(variant.type);
      if (!found) {
        return refuse(
          `union whose case "${variant.name ?? variant.type.kind}" is a ${variant.type.kind} that cannot be a case`,
        );
      }
      if (variant.type.kind === "literal" && !union.discriminator) {
        if (cases.some((c) => c.type === found.type)) continue;
        ofLiteral.add(found.type);
      } else if (ofLiteral.has(found.type) && !union.discriminator) {
        cases.splice(
          cases.findIndex((c) => c.type === found.type),
          1,
        );
        ofLiteral.delete(found.type);
      }
      cases.push({ ...found, ...(union.discriminator && { tag: variant.name }) });
    }
    if (new Set(cases.map((c) => c.type)).size !== cases.length) {
      return refuse("union whose cases share a C# type");
    }
    const declaration = `public union ${name.name}(${cases.map((c) => c.type).join(", ")});`;
    if (union.discriminator) {
      const { property, envelope, envelopeProperty } = union.discriminator;
      if (cases.some((c) => c.tag === undefined)) return refuse("union with a default variant");
      if (envelope === "object" && property === envelopeProperty) {
        return refuse("union whose discriminator and envelope share a name");
      }
      if (envelope === "none" && cases.some((c) => c.kind !== "object")) {
        return refuse("union without an envelope that holds more than models");
      }
      documented = {
        type: self,
        name: name.name,
        ...(union.version && { version: union.version.name }),
        property,
        ...(envelope === "object" && { envelope: envelopeProperty }),
        cases: cases.map((c) => ({ tag: c.tag!, type: c.type })),
      };
      const converter = `${name.name}JsonConverter`;
      lines = [
        ...head,
        `[${attribute}.JsonConverter(typeof(${converter}))]`,
        declaration,
        "",
        discriminatedConverter(
          serialization,
          converter,
          self,
          cases,
          subtypesFirst(context.model, cases),
          property,
          envelope,
          envelopeProperty,
          (found) => takesDiscriminator(context.model, found, property),
        ),
      ];
    } else {
      const objects = cases.filter((c) => c.kind === "object");
      const kinds = cases.filter((c) => c.kind !== "object").map((c) => c.kind);
      // A whole number and a fractional one differ in JSON, so one case of each can share it.
      const numbers = cases.filter((c) => c.kind === "number");
      const split =
        numbers.length === 2 &&
        numbers.filter((c) => integral[c.type] !== undefined).length === 1 &&
        numbers.filter((c) => /^(float|double|decimal)$/.test(c.type)).length === 1;
      const distinct = kinds.filter((kind) => kind !== "number" || !split);
      if (new Set(distinct).size !== distinct.length || (numbers.length > 1 && !split)) {
        return refuse("union whose cases look the same in JSON");
      }
      // With ASP.NET's usual options a number may be written as a string, so say which is which.
      const scalarClash = (kinds.includes("string") && kinds.includes("number")) || split;
      if (objects.length < 2 && !scalarClash) {
        lines = [...head, declaration];
      } else {
        // Each object needs a required property that no other has, to be recognized by.
        const properties = (c: UnionCase) => {
          const found = [];
          for (let type = c.model; type;) {
            found.push(...type.properties);
            type = type.base ? (context.model.types.get(type.base) as ModelDeclaration) : undefined;
          }
          return found;
        };
        const marks = objects.map((c) =>
          properties(c).find(
            (p) =>
              !p.optional &&
              objects.every(
                (o) => o === c || !properties(o).some((other) => other.wireName === p.wireName),
              ),
          ),
        );
        // A model that takes any property is not told apart by one. Objects with no property of
        // their own are told apart by their shape: the first, with more properties first, that
        // has every property it requires and none it does not declare. Nothing is deserialized to
        // decide, as a union that holds itself would read each level twice over.
        const loose = objects.some((c) => c.model?.additionalProperties);
        const marked = objects.map((c, i) => (loose ? undefined : marks[i]));
        const unmarked = objects
          .filter((_, i) => marked[i] === undefined)
          .sort((a, b) => properties(b).length - properties(a).length);
        const tryEach = objects.length > 1 && unmarked.length > 0;
        const names = (c: UnionCase, required: boolean) =>
          `new string[] { ${properties(c)
            .filter((p) => !required || !p.optional)
            .map((p) => stringLiteral(p.wireName))
            .join(", ")} }`;
        const tokens: Record<string, string[]> = {
          string: ["String"],
          number: ["Number"],
          boolean: ["True", "False"],
          array: ["StartArray"],
        };
        const classifier = `${name.name}Classifier`;
        const token = `${json}.JsonTokenType`;
        const none = `throw new ${json}.JsonException(${stringLiteral(`The value is none of the cases of ${name.name}.`)});`;
        lines = [
          ...head,
          `[${attribute}.JsonUnion(TypeClassifier = typeof(${classifier}))]`,
          declaration,
          "",
          `public sealed class ${classifier} : ${attribute}.JsonTypeClassifierFactory<${self}>`,
          "{",
          `    public override ${attribute}.JsonTypeClassifier CreateJsonClassifier(`,
          `        ${attribute}.JsonTypeClassifierContext context,`,
          `        ${json}.JsonSerializerOptions options) =>`,
          `        static (ref ${json}.Utf8JsonReader reader) =>`,
          "        {",
          ...cases
            .filter((c) => c.kind !== "object" && !(split && c.kind === "number"))
            .flatMap((c) =>
              tokens[c.kind].map(
                (t) =>
                  `            if (reader.TokenType == ${token}.${t}) return typeof(${c.type});`,
              ),
            ),
          ...(split
            ? [
                `            if (reader.TokenType == ${token}.Number)`,
                `                return reader.${integral[numbers.find((c) => integral[c.type])!.type]}(out _) ? typeof(${numbers.find((c) => integral[c.type])!.type}) : typeof(${numbers.find((c) => !integral[c.type])!.type});`,
              ]
            : []),
          ...(objects.length === 1
            ? [
                `            if (reader.TokenType == ${token}.StartObject) return typeof(${objects[0].type});`,
              ]
            : []),
          ...(objects.length > 1
            ? [
                `            if (reader.TokenType == ${token}.StartObject)`,
                "            {",
                "                var copy = reader;",
                `                using var document = ${json}.JsonDocument.ParseValue(ref copy);`,
                ...objects.flatMap((c, i) =>
                  marked[i]
                    ? [
                        `                if (document.RootElement.TryGetProperty(${stringLiteral(marked[i]!.wireName)}, out _)) return typeof(${c.type});`,
                      ]
                    : [],
                ),
                ...unmarked.flatMap((c) =>
                  tryEach
                    ? [
                        // A hierarchy takes the properties of the models derived from it.
                        `                if (Fits(document.RootElement, ${names(c, true)}, ${names(c, false)}, ${c.model?.additionalProperties || c.model?.discriminator ? "true" : "false"})) return typeof(${c.type});`,
                      ]
                    : [],
                ),
                "            }",
                "",
              ]
            : []),
          `            ${none}`,
          "        };",
          ...(tryEach
            ? [
                "",
                `    private static bool Fits(${json}.JsonElement root, string[] required, string[] known, bool open)`,
                "    {",
                "        foreach (var name in required)",
                "        {",
                "            if (!root.TryGetProperty(name, out _)) return false;",
                "        }",
                "        if (open) return true;",
                "        foreach (var property in root.EnumerateObject())",
                "        {",
                "            if (global::System.Array.IndexOf(known, property.Name) < 0) return false;",
                "        }",
                "        return true;",
                "    }",
              ]
            : []),
          "}",
        ];
      }
    }
  }
  return {
    path: name.file,
    content: csharpFile(name.namespace, lines.join("\n")),
    ...(documented && { union: documented }),
  };
}

/**
 * True for a case whose additional properties would take the discriminator of the union: one that
 * has them, or is the base of a model that does, where none of those declares that property or is
 * itself told apart by it.
 */
function takesDiscriminator(model: ApiModel, found: UnionCase, property: string): boolean {
  if (!found.model) return false;
  const { ancestors, descendants } = lineage(model);
  // A base is read as the model that its own discriminator names.
  const chain = [found.model, ...ancestors(found.model), ...descendants(found.model)];
  return (
    chain.some((type) => type.additionalProperties !== undefined) &&
    !chain.some(
      (type) =>
        type.discriminator === property || type.properties.some((p) => p.wireName === property),
    )
  );
}

/**
 * The cases in the order a C# \`switch\` over their types takes them: one whose type derives from
 * another's comes first, as C# refuses a branch that an earlier one already covers.
 */
function subtypesFirst(model: ApiModel, cases: UnionCase[]): UnionCase[] {
  const { ancestors } = lineage(model);
  // An array of a subtype is also an array of its base.
  const derives = (a: Omit<UnionCase, "tag">, b: Omit<UnionCase, "tag">): boolean =>
    a.element && b.element
      ? derives(a.element, b.element)
      : !!a.model && !!b.model && ancestors(a.model).includes(b.model);
  const ordered = new Set<UnionCase>();
  const add = (next: UnionCase) => {
    // Its subtypes were added before it.
    if (ordered.has(next)) return;
    cases.filter((other) => derives(other, next)).forEach(add);
    ordered.add(next);
  };
  cases.forEach(add);
  return [...ordered];
}

/** The reader method that tells whether a number is whole and fits, for each whole number type. */
const integral: Record<string, string> = {
  sbyte: "TryGetSByte",
  byte: "TryGetByte",
  short: "TryGetInt16",
  ushort: "TryGetUInt16",
  int: "TryGetInt32",
  uint: "TryGetUInt32",
  long: "TryGetInt64",
  ulong: "TryGetUInt64",
};

function discriminatedConverter(
  serialization: string,
  converter: string,
  self: string,
  cases: UnionCase[],
  written: UnionCase[],
  property: string,
  envelope: "object" | "none",
  envelopeProperty: string,
  strips: (found: UnionCase) => boolean,
): string {
  const tagName = stringLiteral(property);
  const wrapped = envelope === "object";
  const source = wrapped ? `Property(root, ${stringLiteral(envelopeProperty)})` : "root";
  // Numbers of two types would otherwise be widened to one by the switch, and held as its case.
  const cast = cases.filter((c) => c.kind === "number").length > 1 ? `(${self})` : "";
  return `internal sealed class ${converter} : ${attribute}.JsonConverter<${self}>
{
    public override ${self} Read(
        ref ${json}.Utf8JsonReader reader, global::System.Type typeToConvert, ${json}.JsonSerializerOptions options)
    {
        using var document = ${json}.JsonDocument.ParseValue(ref reader);
        var root = document.RootElement;
        var tag = Property(root, ${tagName});
        var name = tag.ValueKind == ${json}.JsonValueKind.String ? tag.GetString() : null;
        return name switch
        {
${cases
  .map((c) => {
    const read = !wrapped && strips(c) ? `Without(root, ${tagName})` : source;
    return `            ${stringLiteral(c.tag!)} => ${cast}Case<${c.type}>(${read}, options),`;
  })
  .join("\n")}
            _ => throw new ${json}.JsonException("Unknown or missing discriminator."),
        };
    }

    public override void Write(
        ${json}.Utf8JsonWriter writer, ${self} value, ${json}.JsonSerializerOptions options)
    {
        switch (value)
        {
${written
  .map(
    (c, i) => `            case ${c.type} case${i}:
                Write(writer, ${stringLiteral(c.tag!)}, case${i}, options);
                break;`,
  )
  .join("\n")}
            default:
                throw new ${json}.JsonException("The union holds no value.");
        }
    }

    private static void Write<TCase>(
        ${json}.Utf8JsonWriter writer, string tag, TCase value, ${json}.JsonSerializerOptions options)
    {
        writer.WriteStartObject();
        writer.WriteString(${tagName}, tag);
${
  wrapped
    ? `        writer.WritePropertyName(${stringLiteral(envelopeProperty)});
        ${serialization}.JsonValues.Write(writer, value, options);`
    : `        var body = ${serialization}.JsonValues.ToElement(value, options);
        foreach (var member in body.EnumerateObject())
        {
            if (member.Name != ${tagName})
            {
                member.WriteTo(writer);
            }
        }`
}
        writer.WriteEndObject();
    }

    private static ${json}.JsonElement Property(${json}.JsonElement root, string name) =>
        root.ValueKind == ${json}.JsonValueKind.Object && root.TryGetProperty(name, out var found)
            ? found
            : throw new ${json}.JsonException($"Expected an object with \\"{name}\\".");

    private static TCase Case<TCase>(${json}.JsonElement element, ${json}.JsonSerializerOptions options) =>
        ${serialization}.JsonValues.FromElement<TCase>(element, options)
            ?? throw new ${json}.JsonException("The value of the union is null.");${
              !wrapped && cases.some(strips)
                ? `

    // The object without its discriminator, which is not an additional property of the case.
    private static ${json}.JsonElement Without(${json}.JsonElement root, string name)
    {
        var buffer = new global::System.Buffers.ArrayBufferWriter<byte>();
        using (var writer = new ${json}.Utf8JsonWriter(buffer))
        {
            writer.WriteStartObject();
            foreach (var member in root.EnumerateObject())
            {
                if (member.Name != name)
                {
                    member.WriteTo(writer);
                }
            }

            writer.WriteEndObject();
        }

        using var copy = ${json}.JsonDocument.Parse(buffer.WrittenMemory);
        return copy.RootElement.Clone();
    }`
                : ""
            }
}`;
}
