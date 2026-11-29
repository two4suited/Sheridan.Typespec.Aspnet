// What a document says of `@discriminated` unions, which ASP.NET Core sees only a converter for.
import { pascalCase } from "../../naming/identifiers.js";
import type { DiscriminatedUnion } from "./choices.js";
import { stringLiteral } from "./writer.js";

export interface DocumentedUnion extends Omit<DiscriminatedUnion, "cases"> {
  /** `schema` names the schema of a case that is wrapped in an envelope. */
  cases: (DiscriminatedUnion["cases"][number] & { schema?: string })[];
}

/**
 * Names the schema of each wrapped case after its union and tag, as @typespec/openapi3 does,
 * without taking the name of a type.
 */
export function documentUnions(unions: DiscriminatedUnion[], types: string[]): DocumentedUnion[] {
  const taken = new Set(types.map((name) => name.toLowerCase()));
  return unions.map((union) => {
    if (union.envelope === undefined) return union;
    return {
      ...union,
      cases: union.cases.map((found) => {
        const wanted = `${union.name}${pascalCase(found.tag).replace(/[^A-Za-z0-9]/g, "")}`;
        let schema = wanted;
        for (let number = 2; taken.has(schema.toLowerCase()); number++) {
          schema = `${wanted}${number}`;
        }
        taken.add(schema.toLowerCase());
        return { ...found, schema };
      }),
    };
  });
}

/** `typeof` cannot name a nullable reference type. */
const typeOf = (type: string) => `typeof(${type.replace(/\?$/, "")})`;

/** The C# that holds the unions and describes one. */
export function declareUnions(unions: DocumentedUnion[]): string {
  const entries = unions.map((union) => {
    const cases = union.cases.map(
      ({ tag, type, schema }) =>
        `                new(${stringLiteral(tag)}, ${typeOf(type)}${schema ? `, ${stringLiteral(schema)}` : ""}),`,
    );
    const envelope = union.envelope === undefined ? "null" : stringLiteral(union.envelope);
    return `        [typeof(${union.type})] = new(
            ${stringLiteral(union.property)},
            ${envelope},
            [
${cases.join("\n")}
            ]),`;
  });
  return `
    private sealed record UnionCase(string Tag, Type Type, string? Schema = null);

    private sealed record DiscriminatedUnion(string Property, string? Envelope, UnionCase[] Cases);

    private static readonly Dictionary<Type, DiscriminatedUnion> Unions = new()
    {
${entries.join("\n")}
    };

    // The unions of each document, by the names of their schemas.
    private static readonly ConditionalWeakTable<OpenApiDocument, ConcurrentDictionary<string, DiscriminatedUnion>>
        Found = new();

    // The unions being described, so that one holding itself is not followed forever.
    private static readonly AsyncLocal<Type[]?> Describing = new();

    // Null for a type whose schema is written where it is used, such as a string or a list.
    private static string? SchemaName(JsonSerializerOptions options, Type type) =>
        OpenApiOptions.CreateDefaultSchemaReferenceId(options.GetTypeInfo(type));

    // The schemas of a union's cases. ASP.NET Core makes a component of each that names one, as
    // it does for the types of a request or a response.
    private static async Task DescribeCases(
        OpenApiSchema schema,
        DiscriminatedUnion union,
        OpenApiSchemaTransformerContext context,
        CancellationToken cancellationToken)
    {
        var type = Nullable.GetUnderlyingType(context.JsonTypeInfo.Type) ?? context.JsonTypeInfo.Type;
        var options = context.JsonTypeInfo.Options;
        Found.GetOrCreateValue(context.Document!)[SchemaName(options, type)!] = union;
        var held = Describing.Value ?? [];
        if (held.Contains(type))
        {
            return;
        }

        Describing.Value = [.. held, type];
        var choices = new List<IOpenApiSchema>();
        foreach (var found in union.Cases)
        {
            var value = await context.GetOrCreateSchemaAsync(
                found.Type, cancellationToken: cancellationToken);
            choices.Add(union.Envelope is null
                ? value
                : new OpenApiSchema
                {
                    Type = JsonSchemaType.Object,
                    Required = new HashSet<string> { union.Property, union.Envelope },
                    Properties = new Dictionary<string, IOpenApiSchema>
                    {
                        [union.Property] = new OpenApiSchema
                        {
                            Type = JsonSchemaType.String,
                            Enum = [found.Tag],
                        },
                        [union.Envelope] = value,
                    },
                    // The name ASP.NET Core gives the component.
                    Metadata = new Dictionary<string, object> { ["x-schema-id"] = found.Schema! },
                });
        }

        Describing.Value = held;
        schema.OneOf = choices;
    }

    // Added once every component is made, so that the mapping can refer to them.
    private static Task DescribeUnions(
        OpenApiDocument document,
        OpenApiDocumentTransformerContext context,
        CancellationToken cancellationToken)
    {
        if (!Found.TryGetValue(document, out var unions))
        {
            return Task.CompletedTask;
        }

        var options = context.ApplicationServices
            .GetRequiredService<IOptions<global::Microsoft.AspNetCore.Http.Json.JsonOptions>>()
            .Value.SerializerOptions;
        foreach (var (name, union) in unions)
        {
            if (document.Components?.Schemas is not { } schemas
                || !schemas.TryGetValue(name, out var component)
                || component is not OpenApiSchema schema)
            {
                continue;
            }

            var mapping = union.Cases.ToDictionary(
                found => found.Tag,
                found => new OpenApiSchemaReference(
                    found.Schema ?? SchemaName(options, found.Type)!, document));
            schema.Type = JsonSchemaType.Object;
            schema.Discriminator = new OpenApiDiscriminator
            {
                PropertyName = union.Property,
                Mapping = mapping,
            };
        }

        return Task.CompletedTask;
    }
`;
}
