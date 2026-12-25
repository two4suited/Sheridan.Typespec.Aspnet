// How form and XML request bodies are turned into JSON before they are bound, in either style
// (ADR 0085). The generated code needs the shape of each value, as neither format says whether a
// value is a number, text or a list.
import {
  resolveEncodedName,
  type Model,
  type ModelProperty,
  type Program,
  type Scalar,
} from "@typespec/compiler";
import type { ApiModel, EncodingModel, ModelDeclaration, TypeRef } from "../../model/types.js";
import { mapScalar } from "./scalars.js";
import { stringLiteral } from "./writer.js";

const mediaType = (type: string) => type.split(";")[0].trim().toLowerCase();

export const isForm = (type: string) => mediaType(type) === "application/x-www-form-urlencoded";

export const isJson = (type: string) => /^application\/(?:[\w.-]+\+)?json$/.test(mediaType(type));

export const isXml = (type: string) =>
  /^(?:application|text)\/xml$|^application\/[\w.-]+\+xml$/.test(mediaType(type));

/** The library of the XML decorators, when the spec uses it. */
const xmlLibrary = await import("@typespec/xml").catch(() => undefined);

const numbers = new Set(
  "sbyte short int long byte ushort uint ulong float double decimal".split(" "),
);

type Kind = "Text" | "Number" | "Boolean" | "Any";

/** How a property is written in XML. */
interface XmlMember {
  name: string;
  attribute: boolean;
  unwrapped: boolean;
  ns?: { uri: string; prefix: string };
}

type Shape =
  | { kind: Kind }
  | { kind: "Array"; item: string; itemName?: string }
  | { kind: "Map"; value: string }
  | {
      kind: "Object";
      properties: Map<string, { shape: string; required: boolean; xml?: XmlMember }>;
      extra?: string;
      /** The element of the model in XML, and the namespace it is in. */
      xmlName?: string;
      xmlNs?: { uri: string; prefix: string };
    };

/** What XML allows as the name of an element, attribute or prefix. */
const xmlName = /^[\p{L}_][\p{L}\p{N}_.-]*$/u;

function checkedName(name: string, what = "name"): string {
  if (!xmlName.test(name)) throw new Refused(`XML ${what} "${name}" that XML cannot hold`);
  return name;
}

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
        const itemName = xml ? nameOf(ref.element) : undefined;
        return add(`Array ${item} ${itemName ?? ""}`, () => ({
          kind: "Array",
          item,
          ...(itemName && { itemName }),
        }));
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
    if (xml) {
      found.xmlName = checkedName(
        resolveEncodedName(program, type.source as Model, "application/xml"),
      );
      const ns = xmlLibrary?.getNs(program, type.source);
      if (ns) found.xmlNs = { uri: ns.namespace, prefix: checkedPrefix(ns.prefix) };
    }
    for (const member of family) {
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
        found.properties.set(property.wireName, {
          shape: held,
          required,
          ...(xml && { xml: xmlMember(property.source as ModelProperty) }),
        });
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

  /** How a property is named and laid out in XML. */
  function xmlMember(property: ModelProperty): XmlMember {
    const ns = xmlLibrary?.getNs(program, property);
    return {
      name: checkedName(resolveEncodedName(program, property, "application/xml")),
      attribute: xmlLibrary?.isAttribute(program, property) ?? false,
      unwrapped: xmlLibrary?.isUnwrapped(program, property) ?? false,
      ...(ns && { ns: { uri: ns.namespace, prefix: checkedPrefix(ns.prefix) } }),
    };
  }

  function checkedPrefix(prefix: string): string {
    checkedName(prefix, "prefix");
    if (/^xml/i.test(prefix)) throw new Refused(`XML prefix "${prefix}" that XML reserves`);
    return prefix;
  }

  /** The name of the element of an item of a list, as TypeSpec names it. */
  function nameOf(ref: TypeRef): string | undefined {
    const name = itemName(ref);
    return name === undefined ? undefined : checkedName(name);
  }

  function itemName(ref: TypeRef): string | undefined {
    if (ref.kind === "scalar") return ref.name;
    if (ref.kind === "nullable") return itemName(ref.type);
    if (ref.kind !== "named") return undefined;
    const type = model.types.get(ref.id)!;
    const source = type.source;
    if (type.kind === "model" || type.kind === "scalar" || type.kind === "enum") {
      return resolveEncodedName(program, source as Model | Scalar, "application/xml");
    }
    return type.name;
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
    if (shape.kind === "Array") {
      return [
        `        ${name}.Item = ${shape.item};`,
        ...(shape.itemName ? [`        ${name}.ItemName = ${stringLiteral(shape.itemName)};`] : []),
      ];
    }
    if (shape.kind === "Map") return [`        ${name}.Extra = ${shape.value};`];
    if (shape.kind !== "Object") return [];
    return [
      ...(shape.xmlName ? [`        ${name}.XmlName = ${stringLiteral(shape.xmlName)};`] : []),
      ...(shape.xmlNs
        ? [
            `        ${name}.XmlNs = (${stringLiteral(shape.xmlNs.uri)}, ${stringLiteral(shape.xmlNs.prefix)});`,
          ]
        : []),
      ...[...shape.properties].flatMap(([wireName, { shape: held, required, xml }]) => [
        `        ${name}.Properties.Add(${stringLiteral(wireName)}, (${held}, ${required}));`,
        ...(xml
          ? [
              `        ${name}.Xml.Add(${stringLiteral(wireName)}, new(${stringLiteral(xml.name)}, ${xml.attribute}, ${xml.unwrapped}, ${xml.ns ? `(${stringLiteral(xml.ns.uri)}, ${stringLiteral(xml.ns.prefix)})` : "null"}));`,
            ]
          : []),
      ]),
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

/// <summary>How a property is named and laid out in XML.</summary>
internal sealed record XmlMember(
    string Name, bool Attribute, bool Unwrapped, (string Uri, string Prefix)? Ns);

/// <summary>What a value of a form or XML body holds.</summary>
internal sealed class BodyShape(BodyKind kind)
{
    public BodyKind Kind { get; } = kind;

    public Dictionary<string, (BodyShape Shape, bool Required)> Properties { get; } =
        new(StringComparer.Ordinal);

    /// <summary>How each property is written in XML, by its name in JSON.</summary>
    public Dictionary<string, XmlMember> Xml { get; } = new(StringComparer.Ordinal);

    /// <summary>The element of a model in XML, and the namespace it is in.</summary>
    public string? XmlName { get; set; }

    public (string Uri, string Prefix)? XmlNs { get; set; }

    /// <summary>The items of an array.</summary>
    public BodyShape? Item { get; set; }

    /// <summary>The element of each item of an array in XML.</summary>
    public string? ItemName { get; set; }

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
        catch (Exception exception) when (
            // A body that ends early is a plain IOException. Its subclasses are faults of the server,
            // or name their own status, as that of a body which is too large does.
            exception is InvalidDataException
            || (exception.GetType() == typeof(IOException)
                && exception.Message.StartsWith("Unexpected end of", StringComparison.Ordinal)
                && !request.HttpContext.RequestAborted.IsCancellationRequested))
        {
            throw new UnreadableRequestException("The form cannot be read.", 400, exception);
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
            throw new UnreadableRequestException("A form value is not the JSON expected.", 400, exception);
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
                throw new UnreadableRequestException("The XML is too large.", 413);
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
                        throw new UnreadableRequestException("The XML is nested too deeply.", 400);
                    }
                }
            }

            using var reader = Open();
            document = XDocument.Load(reader, LoadOptions.PreserveWhitespace);
        }
        catch (XmlException exception)
        {
            throw new UnreadableRequestException("The XML cannot be read.", 400, exception);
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
            case BodyKind.Object or BodyKind.Map when children.Count > 0 || empty || shape.Xml.Count > 0:
                return Members(element, children, shape);
            case BodyKind.Any when children.Count > 0:
                return Members(element, children, shape);
            default:
                // Elements where text belongs are given as an object, which is then refused.
                return children.Count > 0 ? new JsonObject() : Leaf(text, shape.Kind);
        }
    }

    private static JsonObject Members(XElement element, List<XElement> children, BodyShape shape)
    {
        var found = new JsonObject();
        var claimed = new HashSet<XElement>();
        foreach (var (wireName, property) in shape.Properties)
        {
            var held = property.Shape;
            var xml = shape.Xml.TryGetValue(wireName, out var named)
                ? named
                : new XmlMember(wireName, false, false, null);
            if (xml.Attribute)
            {
                var attribute = element.Attributes().FirstOrDefault(
                    one => !one.IsNamespaceDeclaration && one.Name.LocalName == xml.Name);
                if (attribute is not null)
                {
                    found[wireName] = Leaf(attribute.Value, held.Kind);
                }

                continue;
            }

            // The text of the element is a property of its own.
            if (xml.Unwrapped && held.Kind is not (BodyKind.Array or BodyKind.Object or BodyKind.Map))
            {
                var content = string.Concat(element.Nodes().OfType<XText>().Select(one => one.Value));
                // Between elements, the white space is layout.
                if (children.Count > 0)
                {
                    content = content.Trim();
                }

                if (content.Length > 0 || children.Count == 0)
                {
                    found[wireName] = Leaf(content, held.Kind);
                }

                continue;
            }

            var items = children.Where(child => child.Name.LocalName == xml.Name).ToList();
            if (items.Count == 0)
            {
                continue;
            }

            items.ForEach(item => claimed.Add(item));
            if (held.Kind == BodyKind.Array)
            {
                found[wireName] = List(items, held, xml.Unwrapped);
            }
            else if (items.Count > 1)
            {
                // Refused when the value is bound, as a list where none belongs.
                found[wireName] = new JsonArray(items.Select(item => Element(item, held)).ToArray());
            }
            else
            {
                found[wireName] = Element(items[0], held);
            }
        }

        // What the spec does not name is taken by the dictionary of the model, or is a dictionary.
        var extra = shape.Extra ?? (shape.Kind == BodyKind.Any ? shape : null);
        if (extra is not null)
        {
            foreach (var group in children.Where(child => !claimed.Contains(child))
                .GroupBy(child => child.Name.LocalName, StringComparer.Ordinal))
            {
                if (found.ContainsKey(XmlConvert.DecodeName(group.Key)))
                {
                    continue;
                }

                // A list of a dictionary is written inside an element of its key, as a property's is.
                found[XmlConvert.DecodeName(group.Key)] = extra.Kind == BodyKind.Array
                    ? List(group.ToList(), extra, false)
                    : group.Count() > 1
                        ? new JsonArray(group.Select(child => Element(child, extra)).ToArray())
                        : Element(group.First(), extra);
            }
        }

        AddEmptyLists(found, shape);
        return found;
    }

    // A list is the items inside an element of its name, or, when unwrapped, elements of its name.
    // Items repeated in elements of the name are read as well, as a list was once read only so.
    private static JsonArray List(List<XElement> items, BodyShape held, bool unwrapped)
    {
        var item = held.Item!;
        if (!unwrapped && items.Count == 1)
        {
            var only = items[0];
            var inside = only.Elements().ToList();
            var wrapped = inside.Count > 0
                ? inside.All(one => held.ItemName is null || one.Name.LocalName == held.ItemName)
                : string.IsNullOrWhiteSpace(only.Value);
            if (wrapped)
            {
                return new JsonArray(inside.Select(one => Element(one, item)).ToArray());
            }
        }

        return new JsonArray(items.Select(one => Element(one, item)).ToArray());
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

    private static readonly JsonSerializerOptions Written = Options();

    private static JsonSerializerOptions Options()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        global::${rootNamespace}.Serialization.JsonSetup.Configure(options);
        return options;
    }

    /// <summary>Writes a value as the XML its shape describes.</summary>
    public static string WriteXml(
        object? value, Type type, BodyShape shape, JsonSerializerOptions? options = null)
    {
        var json = JsonSerializer.SerializeToElement(
            value, global::${rootNamespace}.Serialization.JsonValues.Info(options ?? Written, type));
        var root = Make(shape.XmlName ?? shape.ItemName ?? "root", shape.XmlNs, json, shape);
        return root.ToString(SaveOptions.DisableFormatting | SaveOptions.OmitDuplicateNamespaces);
    }

    private static XName Named(string name, (string Uri, string Prefix)? ns) =>
        ns is null ? XName.Get(name) : XNamespace.Get(ns.Value.Uri) + name;

    private static XElement Make(
        string name, (string Uri, string Prefix)? ns, JsonElement value, BodyShape shape)
    {
        var element = new XElement(Named(name, ns));
        if (ns is not null)
        {
            element.SetAttributeValue(XNamespace.Xmlns + ns.Value.Prefix, ns.Value.Uri);
        }

        switch (value.ValueKind)
        {
            case JsonValueKind.Object:
                FillObject(element, value, shape);
                break;
            case JsonValueKind.Array:
                foreach (var item in value.EnumerateArray())
                {
                    element.Add(Make(
                        shape.ItemName ?? "item", shape.Item?.XmlNs, item, shape.Item ?? shape));
                }

                break;
            case JsonValueKind.Null:
                break;
            default:
                element.Value = Text(value);
                break;
        }

        return element;
    }

    private static void FillObject(XElement element, JsonElement value, BodyShape shape)
    {
        foreach (var member in value.EnumerateObject())
        {
            if (member.Value.ValueKind == JsonValueKind.Null)
            {
                continue;
            }

            if (!shape.Properties.TryGetValue(member.Name, out var property))
            {
                if (shape.Extra is not null || shape.Kind == BodyKind.Any)
                {
                    element.Add(Make(
                        XmlConvert.EncodeLocalName(member.Name), null, member.Value, shape.Extra ?? shape));
                }

                continue;
            }

            var held = property.Shape;
            var xml = shape.Xml.TryGetValue(member.Name, out var named)
                ? named
                : new XmlMember(member.Name, false, false, null);
            // Declared here when the prefix is free, and always on the element that uses it.
            if (xml.Ns is not null && element.Attribute(XNamespace.Xmlns + xml.Ns.Value.Prefix) is null)
            {
                element.SetAttributeValue(XNamespace.Xmlns + xml.Ns.Value.Prefix, xml.Ns.Value.Uri);
            }

            if (xml.Attribute)
            {
                element.SetAttributeValue(Named(xml.Name, xml.Ns), Text(member.Value));
            }
            else if (xml.Unwrapped && held.Kind is not (BodyKind.Array or BodyKind.Object or BodyKind.Map))
            {
                element.Add(new XText(Text(member.Value)));
            }
            else if (held.Kind == BodyKind.Array && member.Value.ValueKind == JsonValueKind.Array)
            {
                // Wrapped, the items are in an element of the property's name.
                var into = xml.Unwrapped ? element : new XElement(Named(xml.Name, xml.Ns));
                foreach (var item in member.Value.EnumerateArray())
                {
                    var name = xml.Unwrapped ? xml.Name : held.ItemName ?? "item";
                    into.Add(Make(name, xml.Unwrapped ? xml.Ns : held.Item!.XmlNs, item, held.Item!));
                }

                if (!xml.Unwrapped)
                {
                    element.Add(into);
                }
            }
            else
            {
                element.Add(Make(xml.Name, xml.Ns, member.Value, held));
            }
        }
    }

    // Characters XML cannot carry are written as the replacement character.
    private static string Clean(string text)
    {
        try
        {
            XmlConvert.VerifyXmlChars(text);
            return text;
        }
        catch (XmlException)
        {
            var clean = new StringBuilder(text.Length);
            for (var index = 0; index < text.Length; index++)
            {
                if (index + 1 < text.Length && XmlConvert.IsXmlSurrogatePair(text[index + 1], text[index]))
                {
                    clean.Append(text[index]).Append(text[index + 1]);
                    index++;
                }
                else
                {
                    clean.Append(XmlConvert.IsXmlChar(text[index]) ? text[index] : '\uFFFD');
                }
            }

            return clean.ToString();
        }
    }

    private static string Text(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.String => Clean(value.GetString() ?? ""),
        JsonValueKind.True => "true",
        JsonValueKind.False => "false",
        JsonValueKind.Number => value.GetRawText(),
        _ => "",
    };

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
