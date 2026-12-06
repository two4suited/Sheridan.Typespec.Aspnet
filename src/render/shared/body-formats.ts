// How form and XML request bodies are turned into JSON before they are bound, in either style
// (ADR 0085). The generated code needs the shape of each value, as neither format says whether a
// value is a number, text or a list.
import {
  resolveEncodedName,
  type ModelProperty,
  type Program,
  type Type,
} from "@typespec/compiler";
import type { ApiModel, EncodingModel, ModelDeclaration, TypeRef } from "../../model/types.js";
import { mapScalar } from "./scalars.js";
import { stringLiteral } from "./writer.js";

const mediaType = (type: string) => type.split(";")[0].trim().toLowerCase();

export const isForm = (type: string) => mediaType(type) === "application/x-www-form-urlencoded";

export const isJson = (type: string) => /^application\/(?:[\w.-]+\+)?json$/.test(mediaType(type));

export const isXml = (type: string) =>
  /^(?:application|text)\/xml$|^application\/[\w.-]+\+xml$/.test(mediaType(type));

const numbers = new Set(
  "sbyte short int long byte ushort uint ulong float double decimal".split(" "),
);

type Kind = "Text" | "Number" | "Boolean" | "Any";

type Shape =
  | { kind: Kind }
  | { kind: "Array"; item: string }
  | { kind: "Map"; value: string }
  | {
      kind: "Object";
      properties: Map<string, { shape: string; required: boolean }>;
      extra?: string;
    };

/** Why a body has no form or XML reading. */
class Refused extends Error {}

/** Wraps the handler of a Minimal API endpoint. */
const endpointConvention = `    /// <summary>Reads the named content types of an endpoint's body as well as JSON.</summary>
    public static void Accept(IEndpointConventionBuilder endpoint, BodyShape shape, string[] types)
    {
        // Wraps the handler itself, so that it does not matter where middleware sits.
        endpoint.Finally(built =>
        {
            var next = built.RequestDelegate!;
            built.RequestDelegate = async context =>
            {
                await ReadAsJson(context, shape, types);
                await next(context);
            };
        });
    }
`;

/** A filter of a controller's action. An attribute cannot hold a shape, so it names one. */
const actionFilter = (
  shapes: string[],
) => `    /// <summary>Reads the named content types of an action's body as well as JSON.</summary>
    [AttributeUsage(AttributeTargets.Method)]
    public sealed class ReadAttribute(string shape, params string[] types)
        : Attribute, IAsyncResourceFilter, IOrderedFilter
    {
        // After [Consumes], which judges the content type as it was sent.
        public int Order => 1;

        // Before MVC binds the body.
        public async Task OnResourceExecutionAsync(
            ResourceExecutingContext context, ResourceExecutionDelegate next)
        {
            await ReadAsJson(context.HttpContext, Shape(shape), types);
            await next();
        }
    }

    private static BodyShape Shape(string name) => name switch
    {
${shapes.map((name) => `        "${name}" => ${name},`).join("\n")}
        _ => throw new InvalidOperationException($"There is no body shape named {name}."),
    };
`;

export function bodyShapes(program: Program, model: ApiModel, rootNamespace: string) {
  /** Shapes by the name of the C# field holding each. */
  const shapes = new Map<string, Shape>();
  const named = new Map<string, string>();
  const formats = `global::${rootNamespace}.Requests.BodyFormats`;

  function add(key: string, make: () => Shape): string {
    let name = named.get(key);
    if (name) return name;
    name = `Shape${named.size}`;
    // Named first, so that a type holding itself ends here.
    named.set(key, name);
    shapes.set(name, { kind: "Any" });
    shapes.set(name, make());
    return name;
  }

  const leaf = (kind: Kind) => add(kind, () => ({ kind }));

  function scalar(builtin: string | undefined, encoding: EncodingModel | undefined): string {
    const wire = encoding?.wireType ?? builtin;
    const mapped = wire === undefined ? undefined : mapScalar(wire)?.type;
    if (mapped === "bool") return leaf("Boolean");
    return leaf(mapped && numbers.has(mapped) ? "Number" : "Text");
  }

  function literal(value: unknown): string {
    if (typeof value === "boolean") return leaf("Boolean");
    return leaf(typeof value === "number" ? "Number" : "Text");
  }

  function shape(ref: TypeRef, encoding: EncodingModel | undefined, xml: boolean): string {
    switch (ref.kind) {
      case "nullable":
        return shape(ref.type, encoding, xml);
      case "scalar":
        return scalar(ref.name, encoding);
      case "literal":
        return literal(ref.value);
      case "unknown":
        return leaf("Any");
      case "enumMember": {
        const declared = model.types.get(ref.enum)!;
        const member =
          declared.kind === "enum" && declared.members.find((m) => m.name === ref.member);
        return literal(member ? member.value : "");
      }
      case "array": {
        // Such as a pipe delimited list, which JSON holds as text.
        if (encoding?.name?.startsWith("ArrayEncoding.")) return leaf("Text");
        const item = shape(ref.element, encoding, xml);
        return add(`Array ${item}`, () => ({ kind: "Array", item }));
      }
      case "record": {
        const value = shape(ref.value, encoding, xml);
        return add(`Map ${value}`, () => ({ kind: "Map", value }));
      }
      case "named":
        return declaration(ref.id, encoding, xml);
      default:
        throw new Refused(ref.kind);
    }
  }

  function declaration(id: string, encoding: EncodingModel | undefined, xml: boolean): string {
    const type = model.types.get(id)!;
    if (type.kind === "scalar") return scalar(type.builtin, encoding);
    if (type.kind === "enum") return literal(type.members[0]?.value);
    if (type.kind === "union") {
      // A union is read only when all its cases are written alike.
      const kinds = new Set(
        type.variants.map((variant) => {
          const found = shape(variant.type, encoding, xml);
          return shapes.get(found)!.kind;
        }),
      );
      const [kind] = kinds;
      if (!type.discriminator && kinds.size === 1) {
        if (kind === "Text" || kind === "Number" || kind === "Boolean") return leaf(kind);
      }
      throw new Refused("union");
    }
    // XML names are checked for each use, as one shape serves every operation.
    if (xml) refuseXmlNames(type);
    return add(`${xml ? "xml " : ""}${id}`, () => object(type, xml));
  }

  /** A model, with what it inherits and, as a body may name any of them, what derives from it. */
  function object(type: ModelDeclaration, xml: boolean): Shape {
    const found: Shape & { kind: "Object" } = { kind: "Object", properties: new Map() };
    const family: ModelDeclaration[] = [];
    for (
      let current: ModelDeclaration | undefined = type;
      current;
      current = current.base ? (model.types.get(current.base) as ModelDeclaration) : undefined
    ) {
      family.push(current);
    }
    let discriminator = family.find((member) => member.discriminator)?.discriminator;
    if (type.discriminator) {
      const bases = new Set([type.id]);
      for (const other of model.types.values()) {
        if (other.kind === "model" && other.base && bases.has(other.base)) {
          bases.add(other.id);
          family.push(other);
        }
      }
      discriminator = type.discriminator;
    }
    for (const member of family) {
      if (xml) refuseXmlNames(member);
      for (const property of member.properties) {
        const held = shape(property.type, property.encoding, xml);
        const before = found.properties.get(property.wireName);
        // A literal that narrows a property is written alike, so it shares the shape.
        if (before && before.shape !== held) {
          throw new Refused(`property "${property.wireName}" of several types`);
        }
        if (before) continue;
        // What only a derived model requires may be missing from the others.
        const required = !property.optional && (member === type || !type.discriminator);
        found.properties.set(property.wireName, { shape: held, required });
      }
      if (member.additionalProperties) {
        found.extra = shape(member.additionalProperties, member.additionalEncoding, xml);
      }
    }
    if (discriminator && !found.properties.has(discriminator)) {
      found.properties.set(discriminator, { shape: leaf("Text"), required: false });
    }
    return found;
  }

  /** Names and layouts of XML that would not be read as they are declared. */
  function refuseXmlNames(type: ModelDeclaration) {
    const decorated = (source: Type) =>
      "decorators" in source &&
      source.decorators.some((applied) => {
        const namespace = applied.definition?.namespace;
        return namespace?.name === "Xml" && namespace.namespace?.name === "TypeSpec";
      });
    if (decorated(type.source)) throw new Refused("@typespec/xml decorator");
    for (const property of type.properties) {
      if (decorated(property.source)) throw new Refused("@typespec/xml decorator");
      if (property.source.kind !== "ModelProperty") continue;
      const source = property.source as ModelProperty;
      const name = resolveEncodedName(program, source, "application/xml");
      if (name !== source.name && name !== property.wireName) {
        throw new Refused(`XML name "${name}" from @encodedName`);
      }
    }
  }

  return {
    /**
     * The expression naming the shape of a body, or what keeps it from being read as one of the
     * content types.
     */
    of(
      ref: TypeRef,
      contentTypes: string[],
      /** The encoding of values that no property declares. */
      encoding?: EncodingModel,
    ): { shape: string } | { problem: string } {
      const before = named.size;
      try {
        const found = shape(ref, encoding, contentTypes.some(isXml));
        const kind = shapes.get(found)!.kind;
        if (contentTypes.some(isForm) && kind !== "Object" && kind !== "Map") {
          return { problem: "form body that is not a model or dictionary" };
        }
        return { shape: `${formats}.${found}` };
      } catch (error) {
        if (!(error instanceof Refused)) throw error;
        // Shapes left half made would be taken as finished by a later body.
        for (const [key, name] of [...named].slice(before)) {
          named.delete(key);
          shapes.delete(name);
        }
        return { problem: `${error.message} in a form or XML body` };
      }
    },
    /** The generated file, when any body uses it. */
    render(controllers = false): string | undefined {
      if (shapes.size === 0) return undefined;
      return renderBodyFormats(rootNamespace, shapes, controllers);
    },
  };
}

export type BodyShapes = ReturnType<typeof bodyShapes>;

function renderBodyFormats(
  rootNamespace: string,
  shapes: Map<string, Shape>,
  controllers: boolean,
): string {
  const fields = [...shapes].map(
    ([name, { kind }]) => `    internal static readonly BodyShape ${name} = new(BodyKind.${kind});`,
  );
  const links = [...shapes].flatMap(([name, shape]) => {
    if (shape.kind === "Array") return [`        ${name}.Item = ${shape.item};`];
    if (shape.kind === "Map") return [`        ${name}.Extra = ${shape.value};`];
    if (shape.kind !== "Object") return [];
    return [
      ...[...shape.properties].map(
        ([wireName, { shape: held, required }]) =>
          `        ${name}.Properties.Add(${stringLiteral(wireName)}, (${held}, ${required}));`,
      ),
      ...(shape.extra ? [`        ${name}.Extra = ${shape.extra};`] : []),
    ];
  });
  return `// <auto-generated/>
// Generated by Sheridan.Typespec.Aspnet. Do not edit.
#nullable enable

namespace ${rootNamespace}.Requests;

// Inside the namespace, so that a type in the spec cannot hide these.
using global::System;
using global::System.Collections.Generic;
using global::System.IO;
using global::System.Linq;
using global::System.Text;
using global::System.Text.Json;
using global::System.Text.Json.Nodes;
using global::System.Text.RegularExpressions;
using global::System.Threading.Tasks;
using global::System.Xml;
using global::System.Xml.Linq;
${controllers ? "using global::Microsoft.AspNetCore.Mvc.Filters;" : "using global::Microsoft.AspNetCore.Builder;"}
using global::Microsoft.AspNetCore.Http;

internal enum BodyKind
{
    Text,
    Number,
    Boolean,
    Any,
    Object,
    Array,
    Map,
}

/// <summary>What a value of a form or XML body holds.</summary>
internal sealed class BodyShape(BodyKind kind)
{
    public BodyKind Kind { get; } = kind;

    public Dictionary<string, (BodyShape Shape, bool Required)> Properties { get; } =
        new(StringComparer.Ordinal);

    /// <summary>The items of an array.</summary>
    public BodyShape? Item { get; set; }

    /// <summary>The values of a dictionary, or of properties the spec does not name.</summary>
    public BodyShape? Extra { get; set; }
}

/// <summary>Turns form and XML request bodies into JSON, which is then bound and checked.</summary>
internal static class BodyFormats
{
    private const int MaxDepth = 64;

    // An XML body is held whole while it is read, so its size is limited, as a form value's is.
    private const int MaxXmlBytes = 4 * 1024 * 1024;

    private const string Form = "application/x-www-form-urlencoded";

    private static readonly Regex JsonNumber = new(
        @"\\A-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?\\z", RegexOptions.CultureInvariant);

${fields.join("\n")}

    static BodyFormats()
    {
${links.join("\n")}
    }

${controllers ? actionFilter([...shapes.keys()]) : endpointConvention}
    /// <summary>The media type of the request as it was sent, without its parameters.</summary>
    public static string? SentType(HttpRequest request)
    {
        var sent = request.HttpContext.Items[typeof(BodyShape)] as string ?? request.ContentType;
        return sent?.Split(';')[0].Trim().ToLowerInvariant();
    }

    private static async Task ReadAsJson(HttpContext context, BodyShape shape, string[] types)
    {
        var request = context.Request;
        context.Items[typeof(BodyShape)] = request.ContentType;
        if (!global::Microsoft.Net.Http.Headers.MediaTypeHeaderValue.TryParse(
            request.ContentType, out var sent))
        {
            return;
        }

        var type = sent.MediaType.Value ?? "";
        if (!types.Contains(type, StringComparer.OrdinalIgnoreCase))
        {
            return;
        }

        JsonNode? body;
        if (type.Equals(Form, StringComparison.OrdinalIgnoreCase))
        {
            body = await ReadForm(request, shape);
        }
        else if (type.EndsWith("/xml", StringComparison.OrdinalIgnoreCase)
            || type.EndsWith("+xml", StringComparison.OrdinalIgnoreCase))
        {
            body = await ReadXml(request, shape, sent.Encoding);
        }
        else
        {
            return;
        }

        // A body that was not sent stays empty, for the binder to judge.
        var json = body is null ? Array.Empty<byte>() : Encoding.UTF8.GetBytes(body.ToJsonString());
        var stream = new MemoryStream(json, writable: false);
        context.Response.RegisterForDispose(stream);
        request.Body = stream;
        request.ContentLength = json.Length;
        request.ContentType = "application/json; charset=utf-8";
    }

    private static async Task<JsonNode?> ReadForm(HttpRequest request, BodyShape shape)
    {
        IFormCollection form;
        try
        {
            form = await request.ReadFormAsync(request.HttpContext.RequestAborted);
        }
        catch (InvalidDataException exception)
        {
            throw new BadHttpRequestException("The form cannot be read.", 400, exception);
        }

        if (form.Count == 0)
        {
            return null;
        }

        var found = new JsonObject();
        foreach (var (name, values) in form)
        {
            var held = shape.Properties.TryGetValue(name, out var property)
                ? property.Shape
                : shape.Extra;
            if (held is null)
            {
                continue;
            }

            // Each item of a list repeats the name.
            found[name] = held.Kind == BodyKind.Array || values.Count > 1
                ? new JsonArray(values.Select(
                    value => Field(value ?? "", held.Item ?? held)).ToArray())
                : Field(values.ToString(), held);
        }

        AddEmptyLists(found, shape);
        return found;
    }

    // An object or dictionary inside a form is written as JSON, as OpenAPI says.
    private static JsonNode? Field(string text, BodyShape shape)
    {
        if (shape.Kind is not (BodyKind.Object or BodyKind.Map or BodyKind.Array))
        {
            return Leaf(text, shape.Kind);
        }

        try
        {
            return JsonNode.Parse(text);
        }
        catch (JsonException exception)
        {
            throw new BadHttpRequestException("A form value is not the JSON expected.", 400, exception);
        }
    }

    private static async Task<JsonNode?> ReadXml(HttpRequest request, BodyShape shape, Encoding? encoding)
    {
        using var buffer = new MemoryStream();
        var chunk = new byte[81920];
        int read;
        while ((read = await request.Body.ReadAsync(chunk, request.HttpContext.RequestAborted)) > 0)
        {
            if (buffer.Length + read > MaxXmlBytes)
            {
                throw new BadHttpRequestException("The XML is too large.", 413);
            }

            buffer.Write(chunk, 0, read);
        }

        if (buffer.Length == 0)
        {
            return null;
        }

        // No document type, so that no entity can be expanded or fetched.
        var settings = new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Prohibit,
            XmlResolver = null,
        };
        XmlReader Open()
        {
            var stream = new MemoryStream(buffer.GetBuffer(), 0, (int)buffer.Length, writable: false);
            return encoding is null
                ? XmlReader.Create(stream, settings)
                : XmlReader.Create(new StreamReader(stream, encoding), settings);
        }

        XDocument document;
        try
        {
            // Depth is checked before a tree is built, as reading a deep tree overflows the
            // stack, which ends the process.
            using (var depth = Open())
            {
                while (depth.Read())
                {
                    if (depth.NodeType == XmlNodeType.Element && depth.Depth > MaxDepth)
                    {
                        throw new BadHttpRequestException("The XML is nested too deeply.", 400);
                    }
                }
            }

            using var reader = Open();
            document = XDocument.Load(reader, LoadOptions.PreserveWhitespace);
        }
        catch (XmlException exception)
        {
            throw new BadHttpRequestException("The XML cannot be read.", 400, exception);
        }

        return Element(document.Root!, shape);
    }

    // The name of the outermost element is not read.
    private static JsonNode? Element(XElement element, BodyShape shape)
    {
        var children = element.Elements().ToList();
        var text = children.Count == 0 ? element.Value : "";
        var empty = children.Count == 0 && string.IsNullOrWhiteSpace(text);
        switch (shape.Kind)
        {
            case BodyKind.Array when children.Count > 0 || empty:
                return new JsonArray(children.Select(
                    child => Element(child, shape.Item!)).ToArray());
            case BodyKind.Object or BodyKind.Map when children.Count > 0 || empty:
                return Members(children, shape);
            case BodyKind.Any when children.Count > 0:
                return Members(children, shape);
            default:
                // Elements where text belongs are given as an object, which is then refused.
                return children.Count > 0 ? new JsonObject() : Leaf(text, shape.Kind);
        }
    }

    private static JsonObject Members(List<XElement> children, BodyShape shape)
    {
        var found = new JsonObject();
        foreach (var named in children.GroupBy(child => child.Name.LocalName, StringComparer.Ordinal))
        {
            var held = shape.Properties.TryGetValue(named.Key, out var property)
                ? property.Shape
                : shape.Extra ?? (shape.Kind == BodyKind.Any ? shape : null);
            if (held is null)
            {
                continue;
            }

            // Each item of a list is an element of the property's name.
            if (held.Kind == BodyKind.Array || named.Count() > 1)
            {
                found[named.Key] = new JsonArray(named.Select(
                    child => Element(child, held.Item ?? held)).ToArray());
            }
            else
            {
                found[named.Key] = Element(named.First(), held);
            }
        }

        AddEmptyLists(found, shape);
        return found;
    }

    // A list with no items writes nothing, so a required one that is missing is empty.
    private static void AddEmptyLists(JsonObject found, BodyShape shape)
    {
        foreach (var (name, property) in shape.Properties)
        {
            if (property.Required && property.Shape.Kind == BodyKind.Array && !found.ContainsKey(name))
            {
                found[name] = new JsonArray();
            }
        }
    }

    // Text that is not the value expected stays text, for the JSON reader to refuse.
    private static JsonNode? Leaf(string text, BodyKind kind)
    {
        var trimmed = text.Trim();
        if (kind == BodyKind.Boolean && trimmed is "true" or "false")
        {
            return JsonValue.Create(trimmed == "true");
        }

        return kind == BodyKind.Number && JsonNumber.IsMatch(trimmed)
            ? JsonNode.Parse(trimmed)
            : JsonValue.Create(text);
    }
}
`;
}
