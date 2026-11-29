// Which ways to sign in each OpenAPI document declares.
import type { ApiModel, AuthSchemeModel, ServiceModel } from "../../model/types.js";
import { documentName } from "./documentation.js";

type Flow = NonNullable<AuthSchemeModel["flows"]>[number];

export interface DocumentSchemes {
  /** The name of the document of a version, or undefined where there is one document. */
  document?: string;
  schemes: AuthSchemeModel[];
}

/** What a document can say only one of, for a scheme of a name. */
const meaning = ({ type, scheme, in: location, name, openIdConnectUrl }: AuthSchemeModel) =>
  JSON.stringify([type, scheme, location, name, openIdConnectUrl]);

const addresses = ({ authorizationUrl, tokenUrl, refreshUrl }: Flow) =>
  JSON.stringify([authorizationUrl, tokenUrl, refreshUrl]);

/** The flows of two declarations of a scheme, with the scopes of both. */
function joined(first: Flow[], second: Flow[], differ: () => void): Flow[] {
  const flows = new Map(first.map((flow) => [flow.type, flow]));
  for (const flow of second) {
    const held = flows.get(flow.type);
    if (!held) {
      flows.set(flow.type, flow);
      continue;
    }
    if (addresses(held) !== addresses(flow)) differ();
    const scopes = new Map([...flow.scopes, ...held.scopes].map((scope) => [scope.value, scope]));
    flows.set(flow.type, { ...held, scopes: [...scopes.values()] });
  }
  return [...flows.values()];
}

/**
 * The schemes of each document, each name once. A version has the schemes of its own services and
 * of those without versions. Where two services declare a name differently, the document says what
 * the first does, with the scopes of both, and the pair is returned to be reported.
 */
export function documentSchemes(model: ApiModel) {
  const conflicts = new Map<string, AuthSchemeModel>();
  const names = (service: ServiceModel) =>
    service.groups
      .flatMap(({ operations }) => operations)
      .flatMap(({ version }) => (version ? [documentName(version.value)] : []));
  const versions = [...new Set(model.services.flatMap(names))];

  const declared = (services: ServiceModel[]) => {
    const found = new Map<string, AuthSchemeModel>();
    for (const scheme of services.flatMap(({ authSchemes }) => authSchemes)) {
      if (scheme.type === "noAuth") continue;
      const held = found.get(scheme.id);
      if (!held) {
        found.set(scheme.id, scheme);
        continue;
      }
      const differ = () => conflicts.set(scheme.id, scheme);
      if (meaning(held) !== meaning(scheme)) differ();
      else if (held.flows) {
        found.set(scheme.id, { ...held, flows: joined(held.flows, scheme.flows ?? [], differ) });
      }
    }
    return [...found.values()];
  };

  const documents: DocumentSchemes[] =
    versions.length === 0
      ? [{ schemes: declared(model.services) }]
      : versions.map((document) => ({
          document,
          schemes: declared(
            model.services.filter((service) => {
              const own = names(service);
              return own.length === 0 || own.includes(document);
            }),
          ),
        }));
  return { documents, conflicts: [...conflicts.values()] };
}
