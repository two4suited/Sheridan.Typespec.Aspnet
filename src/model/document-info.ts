// What the served OpenAPI document says of the API as a whole, and of an operation beyond what its
// handler shows (ADR 0195).
import {
  getDoc,
  getService,
  getSummary,
  type Namespace,
  type Operation,
  type Program,
} from "@typespec/compiler";
import type { ApiInfo, DocumentExtension, ExternalDocsModel } from "./types.js";

// A spec that uses these decorators imports the library, so it is installed whenever it is needed.
const openapi = await import("@typespec/openapi").catch(() => undefined);

const extensionList = (values: Iterable<[string, unknown]>): DocumentExtension[] =>
  [...values]
    .filter(([name, value]) => name.startsWith("x-") && value !== undefined)
    .map(([name, value]) => ({ name, json: JSON.stringify(value) }));

/** A member left out where there is nothing to say. */
const list = <T>(name: string, items: T[]) => (items.length ? { [name]: items } : {});

export function externalDocsOf(
  program: Program,
  type: Namespace | Operation,
): { externalDocs?: ExternalDocsModel } {
  const found = openapi?.getExternalDocs(program, type);
  return found ? { externalDocs: { ...found } } : {};
}

export function extensionsOf(
  program: Program,
  type: Namespace | Operation,
): { extensions?: DocumentExtension[] } {
  return list("extensions", extensionList(openapi?.getExtensions(program, type) ?? []));
}

/** The `info`, tags and the like that the spec gives a service, or nothing. */
export function apiInfo(
  program: Program,
  service: Namespace,
  /** The value of the version a document is for, which is its version. */
  version: string | undefined,
): { info?: ApiInfo } {
  const given: Record<string, unknown> = { ...openapi?.getInfo(program, service) };
  const info: ApiInfo = {
    title: (given.title as string | undefined) ?? getService(program, service)?.title,
    version: version ?? (given.version as string | undefined),
    summary: (given.summary as string | undefined) ?? getSummary(program, service),
    description: (given.description as string | undefined) ?? getDoc(program, service),
    termsOfService: given.termsOfService as string | undefined,
    contact: given.contact as ApiInfo["contact"],
    license: given.license as ApiInfo["license"],
    ...externalDocsOf(program, service),
    ...extensionsOf(program, service),
    ...list("infoExtensions", extensionList(Object.entries(given))),
    ...list(
      "tags",
      (openapi?.getTagsMetadata(program, service) ?? []).map((tag) => ({
        name: tag.name,
        description: tag.description,
        summary: tag.summary,
        parent: tag.parent,
        kind: tag.kind,
        externalDocs: tag.externalDocs,
        ...list("extensions", extensionList(Object.entries(tag))),
      })),
    ),
  };
  const said = Object.fromEntries(Object.entries(info).filter(([, value]) => value !== undefined));
  return Object.keys(said).length ? { info: said } : {};
}
