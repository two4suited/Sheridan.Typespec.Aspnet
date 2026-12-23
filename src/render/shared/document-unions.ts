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
export function documentUnions(
  unions: DiscriminatedUnion[],
  types: { name: string; version?: string }[],
): DocumentedUnion[] {
  const versions = new Map<string | undefined, Set<string>>();
  /** The names taken in the document of a version: of its types, and of unversioned ones. */
  const takenIn = (version: string | undefined) => {
    let taken = versions.get(version);
    if (!taken) {
      const held = types.filter((type) => !type.version || type.version === version);
      taken = new Set(held.map(({ name }) => name.toLowerCase()));
      versions.set(version, taken);
    }
    return taken;
  };
  return unions.map((union) => {
    if (union.envelope === undefined) return union;
    const taken = takenIn(union.version);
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

    private sealed class DocumentUnions
    {
        /// <summary>The unions of a document, by the names of their schemas.</summary>
        public ConcurrentDictionary<string, DiscriminatedUnion> Named { get; } = new();

        /// <summary>The schemas of the cases of each union already described.</summary>
        public ConcurrentDictionary<Type, IOpenApiSchema[]> Cases { get; } = new();
    }

    private static readonly ConditionalWeakTable<OpenApiDocument, DocumentUnions> Found = new();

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
        var document = Found.GetOrCreateValue(context.Document!);
        document.Named[SchemaName(options, type)!] = union;
        // Each union is described once for a document. Described anew wherever it is met, unions
        // that hold one another would take exponentially longer with each one.
        if (document.Cases.TryGetValue(type, out var described))
        {
            schema.OneOf = [.. described];
            return;
        }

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
        document.Cases[type] = [.. choices];
        schema.OneOf = choices;
    }

    // The component of a merge-patch property holding a union tells its cases apart too.
    private static void NameUnion(OpenApiSchemaTransformerContext context, Type wrapper)
    {
        var held = wrapper.GetGenericArguments()[0];
        if (Unions.TryGetValue(Nullable.GetUnderlyingType(held) ?? held, out var union))
        {
            Found.GetOrCreateValue(context.Document!)
                .Named[SchemaName(context.JsonTypeInfo.Options, wrapper)!] = union;
        }
    }

    // Added once every component is made, so that the mapping can refer to them.
    private static Task DescribeUnions(
        OpenApiDocument document,
        OpenApiDocumentTransformerContext context,
        CancellationToken cancellationToken)
    {
        if (!Found.TryGetValue(document, out var found))
        {
            return Task.CompletedTask;
        }

        var options = context.ApplicationServices
            .GetRequiredService<IOptions<global::Microsoft.AspNetCore.Http.Json.JsonOptions>>()
            .Value.SerializerOptions;
        foreach (var (name, union) in found.Named)
        {
            if (document.Components?.Schemas is not { } schemas
                || !schemas.TryGetValue(name, out var component)
                || component is not OpenApiSchema schema)
            {
                continue;
            }

            var names = union.Cases.ToDictionary(
                one => one.Tag, one => one.Schema ?? SchemaName(options, one.Type)!);
            // Unions of one name share a component, and a host may name components itself. No
            // mapping is better than one that leads elsewhere than the choices.
            var choices = (schema.OneOf ?? [])
                .OfType<OpenApiSchemaReference>()
                .Select(choice => choice.Reference.Id)
                .ToHashSet();
            if (!choices.SetEquals(names.Values))
            {
                continue;
            }

            var mapping = names.ToDictionary(
                one => one.Key, one => new OpenApiSchemaReference(one.Value, document));
            // A choice of null, which a property that can be cleared has, keeps it in the type.
            schema.Type = schema.OneOf!.Any(choice => choice.Type == JsonSchemaType.Null)
                ? JsonSchemaType.Object | JsonSchemaType.Null
                : JsonSchemaType.Object;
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
