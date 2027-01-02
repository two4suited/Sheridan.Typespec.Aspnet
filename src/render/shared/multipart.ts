// Multipart requests (ADR 0176): the parts of a body are a record of their own, and a reader makes
// it from the form of the request.
import type { Program, Type } from "@typespec/compiler";
import { printMembers, type Printed } from "./print-members.js";
import { reportDiagnostic } from "../../lib.js";
import type { ApiModel, PartModel, TypeRef } from "../../model/types.js";
import type { OperationName, ServiceName } from "../../naming/services.js";
import { canEncode, converterOf, isByte, sentConverter } from "./encoded-bodies.js";
import { isReference } from "./references.js";
import type { TypeText } from "./services.js";
import {
  construct,
  heldChecks,
  holds,
  holdsModel,
  uncheckedConstraints,
  validationAttributes,
} from "./validation.js";
import { csharpFile, docComment, stringLiteral } from "./writer.js";

const numeric = /^(u?int\d+|safeint|integer|numeric|float\d*|decimal\d*)$/;

/** How the text of a part is made into the type of its property. */
type Reading =
  | { kind: "file" }
  | { kind: "bytes" }
  /** Text read as a parameter is: `number` says whether the value is a JSON number or boolean. */
  | { kind: "text"; number: boolean; converter?: string }
  /** A JSON document. */
  | { kind: "json" };

/** The multipart bodies of a spec, for the file holding what they all use. */
export function holdsMultipart(model: ApiModel): boolean {
  return model.services.some(({ groups }) =>
    groups.some((group) => group.operations.some(({ body }) => body?.kind === "multipart")),
  );
}

/** True when a part of a multipart body is a file, which makes a `FileContent` to give. */
export function holdsPartFiles(model: ApiModel): boolean {
  return model.services.some(({ groups }) =>
    groups.some((group) =>
      group.operations.some(
        ({ body }) =>
          body?.kind === "multipart" && body.parts.some((part) => part.body.kind === "file"),
      ),
    ),
  );
}

/**
 * The record of the parts of a body and the reader that makes it, or undefined after reporting
 * what cannot be generated.
 */
export function renderParts(
  program: Program,
  model: ApiModel,
  rootNamespace: string,
  service: ServiceName,
  operation: OperationName,
  typeOf: TypeText,
): { path: string; content: string } | undefined {
  const { body } = operation.operation;
  if (body?.kind !== "multipart" || !operation.parts) return undefined;
  const target: Type = operation.operation.source;
  let valid = true;
  const refuse = (what: string) => {
    valid = false;
    reportDiagnostic(program, { code: "unsupported-type", format: { kind: what }, target });
  };
  if (!body.contentTypes.every((type) => type.toLowerCase().startsWith("multipart/form-data"))) {
    refuse(`multipart body sent as ${body.contentTypes.join(", ")}`);
  }

  const file = `global::${rootNamespace}.FileContent`;
  const helpers = `global::${rootNamespace}.Requests.MultipartParts`;
  const parameters = `global::${rootNamespace}.Requests.Parameters`;
  const properties: string[] = [];
  const printed: Printed[] = [];
  const reads: string[] = [];
  const assignments: string[] = [];

  /** What a part of a built-in scalar, or one that derives from it, is read as. */
  function reading(ref: TypeRef): Reading | undefined {
    switch (ref.kind) {
      case "scalar":
        if (ref.name === "bytes") return { kind: "bytes" };
        return { kind: "text", number: numeric.test(ref.name) || ref.name === "boolean" };
      case "named": {
        const type = model.types.get(ref.id)!;
        if (type.kind === "scalar") {
          return type.builtin ? reading({ kind: "scalar", name: type.builtin }) : undefined;
        }
        if (type.kind === "enum") {
          return {
            kind: "text",
            number: type.members.some((member) => typeof member.value === "number"),
          };
        }
        if (type.kind === "union") {
          // Only cases that are JSON documents tell their parts apart; text of a scalar does not.
          return type.variants.every((variant) => isDocument(variant.type))
            ? { kind: "json" }
            : undefined;
        }
        return type.kind === "model" ? { kind: "json" } : undefined;
      }
      case "enumMember":
        return { kind: "text", number: false };
      case "literal":
        return { kind: "text", number: typeof ref.value !== "string" };
      case "array":
      case "record":
      case "unknown":
        return { kind: "json" };
      default:
        return undefined;
    }
  }

  /** True for a value written as a JSON document: a model, list or dictionary. */
  function isDocument(ref: TypeRef): boolean {
    if (ref.kind === "array" || ref.kind === "record") return true;
    return ref.kind === "named" && model.types.get(ref.id)?.kind === "model";
  }

  const converters = `global::${rootNamespace}.Serialization`;
  /**
   * The converter of a part's property holding a list or dictionary of values that `encoded` reads,
   * or of lists of `uint8`, and undefined for any other. One on a property reaches no further than
   * one list or dictionary, so each around it has one.
   */
  function itemsConverter(ref: TypeRef, encoded: string | undefined): string | undefined {
    if (ref.kind === "nullable") return itemsConverter(ref.type, encoded);
    if (ref.kind !== "array" && ref.kind !== "record") return undefined;
    const held = ref.kind === "array" ? ref.element : ref.value;
    if (ref.kind === "array" && isByte(model, held)) {
      return listOf("byte", encoded ?? "ByteConverter");
    }
    const value = held.kind === "nullable" ? held.type : held;
    const collection = value.kind === "array" || value.kind === "record";
    const inner = collection ? itemsConverter(value, encoded) : encoded;
    if (!inner) return undefined;
    const text = typeOf(held, target, true)!;
    const bare = text.replace(/\?$/, "");
    const wrapper = isReference(model, value)
      ? "NullableReferenceItemConverter"
      : "NullableItemConverter";
    const each = bare === text ? inner : `${converters}.${wrapper}<${bare}, ${inner}>`;
    return ref.kind === "array"
      ? `${converters}.ArrayItemsConverter<${text}, ${each}>`
      : `${converters}.DictionaryValuesConverter<${text}, ${each}>`;
  }
  const listOf = (item: string, converter: string) =>
    `${converters}.ArrayItemsConverter<${item}, ${converter.includes("::") ? converter : `${converters}.${converter}`}>`;

  const validation = `global::${rootNamespace}.Validation`;
  /** The checks of a part's value, as for other values, and the constraints no check can make. */
  function checksOf(part: PartModel): string[] {
    if (part.body.kind !== "single") return [];
    const type = part.body.type;
    const kind = holds(model, type);
    const held = heldChecks(
      (part.heldConstraints ?? []).filter((limit) => !limit.notNull),
      validation,
    );
    for (const name of [...uncheckedConstraints(part.constraints ?? {}, kind), ...held.unchecked]) {
      reportDiagnostic(program, { code: "constraint-not-checked", format: { name }, target });
    }
    // Nothing else reaches the models a part holds, as the reader is not a bound parameter.
    const object = holdsModel(model, type);
    return [
      ...validationAttributes(part.constraints ?? {}, kind, validation),
      ...held.attributes,
      ...(object ? [`${validation}.ModelsWithin(Top = true)`] : []),
    ];
  }

  const wireNames = body.parts.map((part) => part.name);
  body.parts.forEach((part: PartModel, index) => {
    const property = operation.parts!.members[index];
    const wire = part.name;
    if (wire !== undefined && wireNames.indexOf(wire) !== index) {
      return refuse(`two parts named "${wire}"`);
    }
    if (wire === undefined) return refuse("unnamed part in a multipart body");
    if (part.headers.length > 0) return refuse(`headers of the part "${wire}"`);
    if (part.body.kind === "multipart") return refuse(`multipart body inside the part "${wire}"`);
    if (part.body.kind === "stream") return refuse(`stream in the part "${wire}"`);
    const required = !part.optional;
    const name = stringLiteral(wire);
    const at = `${index}`;
    let item: string;
    let how: Reading | undefined;
    let encodedAs: string | undefined;
    if (part.body.kind === "file") {
      item = file;
      how = { kind: "file" };
    } else {
      how = reading(part.body.type);
      if (!how) return refuse(`part "${wire}" of a kind that is not read as text`);
      // A scalar with an `@encode` is read as its encoding says, as a parameter is.
      const encoded = part.body.encoded;
      encodedAs = encoded && canEncode(encoded) ? converterOf(rootNamespace, encoded) : undefined;
      // Bytes sent as plain text are text in their encoding (ADR 0132), where others are raw.
      const plain = part.body.contentTypes.every((t) => t.toLowerCase().startsWith("text/plain"));
      if (how.kind === "bytes" && encoded && canEncode(encoded) && plain) {
        how = { kind: "text", number: false, converter: encodedAs };
      }
      if (how.kind === "text" && encoded && encodedAs) {
        how = {
          kind: "text",
          number: /^(u?int\d+|safeint|integer|numeric|float\d*|decimal\d*)$/.test(
            encoded.encoding.wireType,
          ),
          converter: encodedAs,
        };
      }
      const text = typeOf(part.body.type, target, true);
      if (!text) {
        valid = false;
        return;
      }
      item = text.replace(/\?$/, "");
    }

    const many = part.multi;
    const type = many ? `${item}[]` : required ? item : `${item}?`;
    const json = part.body.kind === "single" && how.kind === "json" ? part.body : undefined;
    const valuesConverter =
      json && sentConverter(model, rootNamespace, json.type, item, json.encoded);
    // Only the document reads it: it says how the values are sent.
    // Bytes of a part that is not text are read as they are sent: no converter is said to read them.
    let converter = json
      ? itemsConverter(json.type, encodedAs)
      : how.kind === "text"
        ? encodedAs
        : undefined;
    if (many && converter) converter = listOf(item, converter);
    else if (many && item === "byte") converter = listOf(item, "ByteConverter");
    printed.push({ name: property, secret: part.secret });
    properties.push(
      [
        ...docComment(undefined, "    "),
        `    [global::System.Text.Json.Serialization.JsonPropertyName(${name})]`,
        ...(converter
          ? [`    [global::System.Text.Json.Serialization.JsonConverter(typeof(${converter}))]`]
          : []),
        `    public ${required ? "required " : ""}${type} ${property} { get; init; }${many && !required ? " = [];" : ""}`,
      ].join("\n"),
    );

    if (how.kind === "file" || how.kind === "bytes") {
      checksOf(part);
      const types =
        part.body.kind === "file"
          ? `new string[] { ${part.body.contentTypes.map((t) => stringLiteral(t)).join(", ")} }`
          : "global::System.Array.Empty<string>()";
      reads.push(
        `        var part${at} = ${helpers}.Files(form, ${name}, ${required}, ${many}, ${types});`,
      );
      const make = how.kind === "file" ? `${helpers}.File` : `${helpers}.Bytes`;
      assignments.push(
        many
          ? `            ${property} = global::System.Linq.Enumerable.ToArray(global::System.Linq.Enumerable.Select(part${at}, ${make})),`
          : required
            ? `            ${property} = ${make}(part${at}[0]),`
            : `            ${property} = part${at}.Count == 0 ? null : ${make}(part${at}[0]),`,
      );
      return;
    }

    const attributes = checksOf(part);
    const checked = (value: string) =>
      attributes.length === 0
        ? value
        : `${parameters}.Check<${item}>(${value}, ${name}, ${attributes.map(construct).join(", ")})`;
    reads.push(
      `        var part${at} = await ${helpers}.TextsAsync(form, ${name}, ${required}, ${many}, cancellationToken);`,
    );
    const settings = valuesConverter
      ? `, global::${rootNamespace}.Serialization.AdditionalJson.With<${valuesConverter}>.Options`
      : "";
    const read = (text: string) =>
      how.kind === "json"
        ? `${helpers}.Json<${item}>(${text}, ${name}${settings})`
        : `${parameters}.Value<${item}${(how as { converter?: string }).converter ? `, ${(how as { converter?: string }).converter}` : ""}>(${text}, ${(how as { number: boolean }).number}, ${name})`;
    assignments.push(
      many
        ? `            ${property} = global::System.Linq.Enumerable.ToArray(global::System.Linq.Enumerable.Select(part${at}, text => ${checked(read("text"))})),`
        : required
          ? `            ${property} = ${checked(read(`part${at}[0]`))},`
          : `            ${property} = part${at}.Length == 0 ? default(${item}?) : ${checked(read(`part${at}[0]`))},`,
    );
  });
  if (!valid) return undefined;

  const type = operation.parts.type.name;
  const lines = [
    `/// <summary>The parts of the body of <c>${service.name}.${operation.method.replace(/^@/, "")}</c>.</summary>`,
    `public sealed record ${type}`,
    "{",
    properties.join("\n\n"),
    // A record prints every property, so one with a secret says itself what it prints.
    ...(printed.some(({ secret }) => secret) ? ["", ...printMembers(printed, false, false)] : []),
    "}",
    "",
    `internal static class ${operation.parts.reader}`,
    "{",
    `    public static async global::System.Threading.Tasks.Task<${type}> ReadAsync(`,
    "        global::Microsoft.AspNetCore.Http.HttpRequest request,",
    "        global::System.Threading.CancellationToken cancellationToken)",
    "    {",
    `        var form = await ${helpers}.ReadAsync(request, cancellationToken);`,
    ...reads,
    `        return new ${type}`,
    "        {",
    ...assignments,
    "        };",
    "    }",
    "}",
  ];
  return {
    path: operation.parts.type.file,
    content: csharpFile(service.namespace, lines.join("\n")),
  };
}

/** What every reader of a multipart body uses. */
export function renderMultipartParts(rootNamespace: string, files: boolean): string {
  return csharpFile(
    `${rootNamespace}.Requests`,
    `// Inside the namespace, so that a type of the spec named alike does not hide these.
using global::System;
using global::System.Collections.Generic;
using global::System.IO;
using global::System.Linq;
using global::System.Text;
using global::System.Text.Json;
using global::System.Threading;
using global::System.Threading.Tasks;
using global::Microsoft.AspNetCore.Http;

/// <summary>Reads the parts of a multipart body. What cannot be read is answered with 400.</summary>
internal static class MultipartParts
{
    /// <summary>
    /// Reads the form of the request, whose files ASP.NET Core holds in memory up to a limit and then
    /// in a file, which it removes with the request.
    /// </summary>
    public static async Task<IFormCollection> ReadAsync(HttpRequest request, CancellationToken cancellationToken)
    {
        if (request.ContentType is null
            || !request.ContentType.StartsWith("multipart/form-data", StringComparison.OrdinalIgnoreCase))
        {
            throw new UnreadableRequestException("The request must be multipart/form-data.", 415);
        }

        try
        {
            return await request.ReadFormAsync(cancellationToken);
        }
        catch (Exception error) when (
            // A body that ends early, or has text on a boundary line, is a plain IOException. Its
            // subclasses are faults of the server, or name their own status, as that of a body which
            // is too large does.
            error is InvalidDataException
            || (error.GetType() == typeof(IOException)
                && (error.Message.StartsWith("Unexpected end of", StringComparison.Ordinal)
                    || error.Message.StartsWith("Unexpected data found", StringComparison.Ordinal))
                && !cancellationToken.IsCancellationRequested))
        {
            throw new UnreadableRequestException("The multipart body is not valid.", error);
        }
    }

    /// <summary>The text of each part of the name: those sent as fields, and those sent as files.</summary>
    public static async Task<string[]> TextsAsync(
        IFormCollection form, string name, bool required, bool many, CancellationToken cancellationToken)
    {
        var found = new List<string>();
        if (form.TryGetValue(name, out var fields))
        {
            found.AddRange(fields.OfType<string>());
        }

        foreach (var file in form.Files.GetFiles(name))
        {
            // Its text is in the character set that its content type names.
        var charset = global::Microsoft.Net.Http.Headers.MediaTypeHeaderValue.TryParse(file.ContentType, out var type)
            ? type.Encoding
            : null;
        using var reader = new StreamReader(file.OpenReadStream(), charset ?? Encoding.UTF8);
            found.Add(await reader.ReadToEndAsync(cancellationToken));
        }

        Count(found.Count, name, required, many);
        return [.. found];
    }

    /// <summary>The files of the name, whose content types are those the spec names.</summary>
    public static IReadOnlyList<IFormFile> Files(
        IFormCollection form, string name, bool required, bool many, string[] types)
    {
        // A part sent with no filename is a field to ASP.NET Core, whose text is not its bytes.
        if (form.TryGetValue(name, out var fields) && fields.Count > 0)
        {
            throw new UnreadableRequestException($"The part \\"{name}\\" must be sent as a file, with a filename.");
        }

        var files = form.Files.GetFiles(name);
        Count(files.Count, name, required, many);
        foreach (var file in files)
        {
            if (!Accepts(types, file.ContentType))
            {
                throw new UnreadableRequestException($"The part \\"{name}\\" has a content type that is not accepted.", 415);
            }
        }

        return files;
    }

    private static bool Accepts(string[] types, string? sent)
    {
        if (types.Length == 0 || types.Contains("*/*"))
        {
            return true;
        }

        var media = sent?.Split(';')[0].Trim();
        return media is not null && types.Any(type =>
            string.Equals(type, media, StringComparison.OrdinalIgnoreCase)
            || (type.EndsWith("/*", StringComparison.Ordinal)
                && media.StartsWith(type[..^1], StringComparison.OrdinalIgnoreCase)));
    }

    private static void Count(int count, string name, bool required, bool many)
    {
        if (required && count == 0)
        {
            throw new UnreadableRequestException($"The part \\"{name}\\" is required.");
        }

        if (!many && count > 1)
        {
            throw new UnreadableRequestException($"The part \\"{name}\\" is sent more than once.");
        }
    }

    /// <summary>The value of a part sent as JSON.</summary>
    public static T Json<T>(string text, string name, JsonSerializerOptions? options = null)
    {
        try
        {
            var value = global::${rootNamespace}.Serialization.JsonValues.FromText<T>(
                text, options ?? global::${rootNamespace}.Serialization.AdditionalJson.Options)
                ?? throw new UnreadableRequestException($"The part \\"{name}\\" is not valid.");
            return global::${rootNamespace}.Serialization.Finite.Holds(value)
                ? value
                : throw new UnreadableRequestException($"The part \\"{name}\\" is not valid.");
        }
        catch (JsonException error)
        {
            throw new UnreadableRequestException($"The part \\"{name}\\" is not valid.", error);
        }
    }

${
  files
    ? `    /// <summary>A file of a part, whose contents are read from its stream.</summary>
    public static global::${rootNamespace}.FileContent File(IFormFile file) =>
        new(file.OpenReadStream()) { ContentType = file.ContentType, FileName = file.FileName };

`
    : ""
}    public static byte[] Bytes(IFormFile file)
    {
        using var stream = file.OpenReadStream();
        using var copy = new MemoryStream();
        stream.CopyTo(copy);
        return copy.ToArray();
    }
}`,
  );
}
