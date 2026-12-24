// The C# that says in a served document what the spec says of the API (ADR 0195).
import type { ApiModel, ApiInfo, DocumentExtension } from "../../model/types.js";
import { documentName } from "./documentation.js";
import { stringLiteral } from "./writer.js";

export interface DocumentedApi {
  /** The document of a version, or undefined where there is one document. */
  document?: string;
  info: ApiInfo;
}

/**
 * What each document says of its API. A document of several services says nothing of any, as none
 * of them can speak for the whole.
 */
export function documentedApis(model: ApiModel): DocumentedApi[] {
  const versioned = model.services.some(({ version }) => version);
  const services = model.services.flatMap((service) => {
    const operation = service.groups.flatMap((group) => group.operations)[0];
    if (!operation) return [];
    const document = operation.version && documentName(operation.version.value);
    return [{ document, info: service.info }];
  });
  // A service with no version is in the document of every version.
  const documents = versioned
    ? new Set(services.flatMap(({ document }) => document ?? []))
    : [undefined];
  return [...documents].flatMap((document) => {
    const held = services.filter(
      (service) => service.document === document || service.document === undefined,
    );
    const info = held.length === 1 ? held[0].info : undefined;
    return info ? [{ ...(document !== undefined && { document }), info }] : [];
  });
}

const address = (url: string) => `new Uri(${stringLiteral(url)}, UriKind.RelativeOrAbsolute)`;

/** The object initialiser of the members that have a value. */
function object(type: string, members: [name: string, value: string | undefined][]): string {
  const given = members.flatMap(([name, value]) =>
    value === undefined ? [] : [`${name} = ${value}`],
  );
  return `new ${type} { ${given.join(", ")} }`;
}

const text = (value: string | undefined) =>
  value === undefined ? undefined : stringLiteral(value);
const uri = (value: string | undefined) => (value === undefined ? undefined : address(value));

const pairs = (extensions: DocumentExtension[]) =>
  extensions.flatMap(({ name, json }) => [stringLiteral(name), stringLiteral(json)]).join(", ");

const externalDocs = ({ url, description }: { url: string; description?: string }) =>
  object("OpenApiExternalDocs", [
    ["Url", address(url)],
    ["Description", text(description)],
  ]);

function statements(info: ApiInfo): string[] {
  const set = (name: string, value: string | undefined) =>
    value === undefined ? [] : [`document.Info.${name} = ${value};`];
  const { contact, license } = info;
  return [
    ...set("Title", text(info.title)),
    ...set("Version", text(info.version)),
    ...set("Summary", text(info.summary)),
    ...set("Description", text(info.description)),
    ...set("TermsOfService", uri(info.termsOfService)),
    ...set(
      "Contact",
      contact &&
        object("OpenApiContact", [
          ["Name", text(contact.name)],
          ["Url", uri(contact.url)],
          ["Email", text(contact.email)],
        ]),
    ),
    ...set(
      "License",
      license &&
        object("OpenApiLicense", [
          ["Name", text(license.name)],
          ["Url", uri(license.url)],
          ["Identifier", text(license.identifier)],
        ]),
    ),
    ...(contact?.extensions
      ? [`Extend(document.Info.Contact!, ${pairs(contact.extensions)});`]
      : []),
    ...(license?.extensions
      ? [`Extend(document.Info.License!, ${pairs(license.extensions)});`]
      : []),
    ...(info.infoExtensions ? [`Extend(document.Info, ${pairs(info.infoExtensions)});`] : []),
    ...(info.extensions ? [`Extend(document, ${pairs(info.extensions)});`] : []),
    ...(info.externalDocs ? [`document.ExternalDocs = ${externalDocs(info.externalDocs)};`] : []),
    ...(info.tags ?? []).flatMap((tag, index) => {
      const held = `tag${index}`;
      const value = (name: string, given: string | undefined) =>
        given === undefined ? [] : [`${held}.${name} = ${given};`];
      return [
        `var ${held} = Tag(document, ${stringLiteral(tag.name)});`,
        ...value("Description", text(tag.description)),
        ...value("Summary", text(tag.summary)),
        ...value("Kind", text(tag.kind)),
        ...value(
          "Parent",
          tag.parent === undefined
            ? undefined
            : `new OpenApiTagReference(${stringLiteral(tag.parent)}, document)`,
        ),
        ...value("ExternalDocs", tag.externalDocs && externalDocs(tag.externalDocs)),
        ...(tag.extensions ? [`Extend(${held}, ${pairs(tag.extensions)});`] : []),
      ];
    }),
  ];
}

/** The transformer that says what the spec says of the API, and the method that finds a tag. */
export function declareApi(apis: DocumentedApi[]): string {
  const body = apis.flatMap(({ document, info }) => {
    const lines = statements(info);
    return document === undefined
      ? lines.map((line) => `        ${line}`)
      : [
          `        if (context.DocumentName == ${stringLiteral(document)})`,
          "        {",
          ...lines.map((line) => `            ${line}`),
          "        }",
        ];
  });
  const tagged = apis.some(({ info }) => info.tags?.length);
  return `
    private static Task DescribeApi(
        OpenApiDocument document,
        OpenApiDocumentTransformerContext context,
        CancellationToken cancellationToken)
    {
${body.join("\n")}
        return Task.CompletedTask;
    }
${
  tagged
    ? `
    private static OpenApiTag Tag(OpenApiDocument document, string name)
    {
        var tags = document.Tags ??= new HashSet<OpenApiTag>();
        var tag = tags.FirstOrDefault(found => found.Name == name);
        if (tag is null)
        {
            tags.Add(tag = new OpenApiTag { Name = name });
        }

        return tag;
    }
`
    : ""
}`;
}
