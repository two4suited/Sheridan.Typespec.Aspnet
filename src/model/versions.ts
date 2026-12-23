// Reads each version of a versioned service as a service of its own (ADR 0020).
import { isNeverType, listServices, type Enum, type Program, type Type } from "@typespec/compiler";
import { unsafe_mutateSubgraphWithNamespace } from "@typespec/compiler/experimental";
import {
  getAllHttpServices,
  getHttpService,
  type HttpServer,
  type HttpService,
} from "@typespec/http";
import { reportDiagnostic } from "../lib.js";
import { pascalCase } from "../naming/identifiers.js";
import { namespacePath } from "./collect-types.js";
import type { OperationModel, VersionRef } from "./types.js";

// A spec that is versioned imports the library, so it is installed whenever it is needed.
const versioning = await import("@typespec/versioning").catch(() => undefined);

export interface SnapshotVersion {
  ref: VersionRef;
  /** The value a request names the version by. */
  value: string;
  /** The enum that lists the versions. */
  versions: Enum;
}

export interface ReadService {
  service: HttpService;
  version?: SnapshotVersion;
}

/** The services of a spec, with one for each version of a versioned service. */
export function readServices(program: Program): ReadService[] {
  const declared = listServices(program);
  const mutators = declared.map(({ type }) => versioning?.getVersioningMutators(program, type));
  if (mutators.every((found) => found === undefined)) {
    const [services, diagnostics] = getAllHttpServices(program);
    program.reportDiagnostics(diagnostics);
    // Generating a versioned service as one would silently merge its versions.
    for (const { namespace } of services) {
      if (!versioning && namespace.decorators.some((d) => d.decorator.name === "$versioned")) {
        reportDiagnostic(program, { code: "versioning-unavailable", target: namespace });
      }
    }
    return services.map((service) => ({ service }));
  }

  return declared.flatMap(({ type }, index): ReadService[] => {
    const read = (namespace: typeof type) => {
      const [service, diagnostics] = getHttpService(program, namespace);
      program.reportDiagnostics(diagnostics);
      return service;
    };
    const found = mutators[index];
    if (!found) return [{ service: read(type) }];
    const snapshot = (mutator: Parameters<typeof unsafe_mutateSubgraphWithNamespace>[1][number]) =>
      unsafe_mutateSubgraphWithNamespace(program, [mutator], type).type as typeof type;
    // An unversioned service that uses a versioned library is read at the version it depends on.
    if (found.kind === "transient") return [{ service: read(snapshot(found.mutator)) }];
    // Compared without case, because folders on macOS and Windows ignore it.
    const taken = new Set<string>();
    return found.snapshots.map(({ version, mutator }) => {
      const wanted = pascalCase(version.name);
      let part = wanted;
      for (let number = 2; taken.has(part.toLowerCase()); number++) part = `${wanted}_${number}`;
      taken.add(part.toLowerCase());
      if (part !== wanted) {
        reportDiagnostic(program, {
          code: "name-collision",
          messageId: "rename",
          format: { name: wanted, used: part },
          target: version.enumMember,
        });
      }
      return {
        service: read(snapshot(mutator)),
        version: {
          ref: { name: version.name, part, service: namespacePath(type) },
          value: version.value,
          versions: version.enumMember.enum,
        },
      };
    });
  });
}

/** True for the version enum, one of its members, or a copy of either made for a version. */
function isVersionType(type: Type, versions: Enum): boolean {
  const declared = type.kind === "EnumMember" ? type.enum : type;
  return (
    declared.kind === "Enum" &&
    !isNeverType(declared) &&
    (declared === versions || (declared.node !== undefined && declared.node === versions.node))
  );
}

/** The path of a server URL, which follows its scheme and host. */
const pathPart = (url: string) => url.replace(/^([^/]*:)?\/\/[^/]*/, "").replace(/^[^/]+/, "");

/** The parameters of a server that stand for the version. */
function versionVariables(server: HttpServer, versions: Enum): string[] {
  return [...server.parameters]
    .filter(([, parameter]) => isVersionType(parameter.type, versions))
    .map(([name]) => name);
}

/** The URL of a server for one version. */
export function serverUrl(server: HttpServer, { versions, value }: SnapshotVersion): string {
  return versionVariables(server, versions).reduce(
    (url, name) => url.replaceAll(`{${name}}`, encodeURIComponent(value)),
    server.url,
  );
}

/**
 * Says how requests name the version of an operation. A path parameter declared with the version
 * enum has one value, so it becomes part of the route and no input of the service.
 */
export function versioned<T extends Omit<OperationModel, "auth" | "anonymous" | "requirements">>(
  program: Program,
  operation: T,
  version: SnapshotVersion,
  servers: HttpServer[],
): T {
  const { versions, value } = version;
  const required: NonNullable<OperationModel["version"]>["required"] = [];
  let { uriTemplate, path } = operation;
  let inPath = false;
  const parameters = operation.parameters.flatMap((parameter) => {
    const { source } = parameter;
    if (source.kind !== "ModelProperty" || !isVersionType(source.type, versions)) {
      return [parameter];
    }
    if (parameter.in === "path") {
      inPath = true;
      const written = encodeURIComponent(value);
      const name = parameter.wireName;
      const replace = (text: string) =>
        text
          .replaceAll(`{/${name}}`, `/${written}`)
          .replaceAll(`{+${name}}`, written)
          .replaceAll(`{${name}}`, written);
      uriTemplate = replace(uriTemplate);
      path = replace(path);
      return [];
    }
    // A cookie would neither choose the version nor be held to it.
    if (parameter.in === "cookie") {
      reportDiagnostic(program, {
        code: "version-cookie",
        format: { name: parameter.wireName },
        target: source,
      });
    }
    if (parameter.in !== "query" && parameter.in !== "header") return [parameter];
    if (parameter.optional) {
      reportDiagnostic(program, {
        code: "optional-version-parameter",
        format: { name: parameter.wireName },
        target: source,
      });
    }
    required.push({ in: parameter.in, name: parameter.wireName });
    const { type } = parameter;
    // The one member this version can be named by, which routing then requires.
    return [
      type.kind === "named"
        ? {
            ...parameter,
            type: { kind: "enumMember" as const, enum: type.id, member: version.ref.name },
          }
        : parameter,
    ];
  });
  const inServer = servers.some((server) =>
    versionVariables(server, versions).some((name) => pathPart(server.url).includes(`{${name}}`)),
  );
  return {
    ...operation,
    uriTemplate,
    path,
    parameters,
    version: {
      value,
      required,
      server: !inPath && inServer && required.length === 0,
      prefix: !inPath && !inServer && required.length === 0,
    },
  };
}
