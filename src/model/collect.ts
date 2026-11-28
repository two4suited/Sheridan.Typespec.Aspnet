import {
  isErrorModel,
  serializeValueAsJson,
  type ModelProperty,
  type Namespace,
  type Program,
} from "@typespec/compiler";
import {
  getAllHttpServices,
  getPatchOptions,
  getServers,
  isBody,
  isOverloadSameEndpoint,
  isSharedRoute,
  resolveAuthentication,
  type HttpAuth,
  type HttpOperation,
  type HttpOperationParameter,
  type HttpOperationPart,
  type HttpPayloadBody,
  type HttpProperty,
  type HttpService,
} from "@typespec/http";
import { reportDiagnostic } from "../lib.js";
import { documentation, encodingOf, namespacePath, TypeCollector } from "./collect-types.js";
import type {
  ApiModel,
  AuthSchemeModel,
  BodyModel,
  GroupModel,
  OperationModel,
  ParameterModel,
  ResponseModel,
  ServiceModel,
} from "./types.js";

/** Reads a compiled program into the style-neutral model. Problems are reported as diagnostics. */
export function collectModel(program: Program): ApiModel {
  const [services, diagnostics] = getAllHttpServices(program);
  program.reportDiagnostics(diagnostics);

  const collector = new TypeCollector(program);
  return {
    services: services.map((service) => collectService(program, collector, service)),
    types: collector.types,
  };
}

function collectService(
  program: Program,
  collector: TypeCollector,
  service: HttpService,
): ServiceModel {
  // Generating a versioned service as one would silently merge its versions.
  if (isVersioned(service.namespace)) {
    reportDiagnostic(program, { code: "versioning-unsupported", target: service.namespace });
  }
  const authentication = resolveAuthentication(service);
  const groups = new Map<HttpOperation["container"], GroupModel>();

  for (const operation of service.operations) {
    // An overload on the same route is another signature for one endpoint, not another endpoint.
    const { overloading } = operation;
    if (overloading && isOverloadSameEndpoint({ ...operation, overloading })) continue;

    let group = groups.get(operation.container);
    if (!group) {
      const container = operation.container;
      group = {
        ...documentation(program, container),
        name: container.name,
        namespace: namespacePath(container.namespace),
        kind: container.kind === "Interface" ? "interface" : "namespace",
        operations: [],
        source: container,
      };
      groups.set(container, group);
    }

    const auth =
      authentication.operationsAuth.get(operation.operation) ?? authentication.defaultAuth;
    group.operations.push({
      ...collectOperation(program, collector, operation, group.name),
      auth: auth.options.map((option) => ({
        requirements: option.all.map((ref) => ({
          scheme: ref.auth.id,
          scopes: ref.kind === "noAuth" ? [] : [...ref.scopes],
        })),
      })),
    });
  }

  return {
    ...documentation(program, service.namespace),
    namespace: namespacePath(service.namespace),
    servers: (getServers(program, service.namespace) ?? []).map((server) => ({
      url: server.url,
      ...(server.description && { description: server.description }),
    })),
    authSchemes: authentication.schemes.map(collectScheme),
    groups: [...groups.values()],
  };
}

function isVersioned(namespace: Namespace): boolean {
  for (let current: Namespace | undefined = namespace; current; current = current.namespace) {
    if (current.decorators.some((applied) => applied.decorator.name === "$versioned")) return true;
  }
  return false;
}

function collectScheme(auth: HttpAuth): AuthSchemeModel {
  return {
    id: auth.id,
    type: auth.type,
    ...(auth.description && { doc: auth.description }),
    ...(auth.type === "http" && { scheme: auth.scheme }),
    ...(auth.type === "apiKey" && { in: auth.in, name: auth.name }),
    ...(auth.type === "openIdConnect" && { openIdConnectUrl: auth.openIdConnectUrl }),
    ...(auth.type === "oauth2" && {
      flows: auth.flows.map((flow) => ({
        type: flow.type,
        ...("authorizationUrl" in flow && { authorizationUrl: flow.authorizationUrl }),
        ...("tokenUrl" in flow && { tokenUrl: flow.tokenUrl }),
        ...(flow.refreshUrl && { refreshUrl: flow.refreshUrl }),
      })),
    }),
  };
}

function collectOperation(
  program: Program,
  collector: TypeCollector,
  operation: HttpOperation,
  group: string,
): Omit<OperationModel, "auth"> {
  const name = operation.operation.name;
  const usage = [group, name];
  const body = operation.parameters.body;
  const outsideRequest = outsideBody(operation.parameters.properties);

  return {
    ...documentation(program, operation.operation),
    name,
    verb: operation.verb,
    path: operation.path,
    uriTemplate: operation.uriTemplate,
    sharedRoute: isSharedRoute(program, operation.operation),
    implicitOptionality:
      operation.verb === "patch" &&
      Boolean(getPatchOptions(program, operation.operation)?.implicitOptionality),
    parameters: operation.parameters.parameters.map((parameter) =>
      collectParameter(program, collector, parameter, usage),
    ),
    body: body && {
      ...collectBody(program, collector, body, [...usage, "request"], outsideRequest),
      optional: body.property?.optional ?? false,
    },
    responses: operation.responses.map((response): ResponseModel => ({
      ...(response.description && { doc: response.description }),
      status:
        response.statusCodes === "*"
          ? "default"
          : typeof response.statusCodes === "number"
            ? response.statusCodes
            : { start: response.statusCodes.start, end: response.statusCodes.end },
      isError: [
        response.type,
        ...response.responses.map((content) => content.body && bodyType(content.body)),
      ].some((type) => type !== undefined && isErrorModel(program, type)),
      contents: response.responses.map((content) => ({
        headers: Object.entries(content.headers ?? {}).map(([wireName, property]) =>
          headerParameter(program, collector, wireName, property, [...usage, "response"]),
        ),
        body:
          content.body &&
          collectBody(
            program,
            collector,
            content.body,
            [...usage, "response"],
            outsideBody(content.properties),
          ),
      })),
    })),
    source: operation.operation,
  };
}

function withEncoding(program: Program, property: ModelProperty) {
  const encoding = encodingOf(program, property);
  return encoding && { encoding };
}

function headerParameter(
  program: Program,
  collector: TypeCollector,
  wireName: string,
  property: ModelProperty,
  usage: string[],
): ParameterModel {
  return {
    ...documentation(program, property),
    ...withEncoding(program, property),
    name: property.name,
    wireName,
    in: "header",
    type: collector.reference(property.type, [...usage, property.name]),
    optional: property.optional,
    explode: false,
    source: property,
  };
}

function collectParameter(
  program: Program,
  collector: TypeCollector,
  parameter: HttpOperationParameter,
  usage: string[],
): ParameterModel {
  const property = parameter.param;
  return {
    ...documentation(program, property),
    ...withEncoding(program, property),
    name: property.name,
    wireName: parameter.name,
    in: parameter.type,
    type: collector.reference(property.type, [...usage, property.name]),
    optional: property.optional,
    ...(property.defaultValue && {
      default: serializeValueAsJson(program, property.defaultValue, property),
    }),
    explode: "explode" in parameter ? Boolean(parameter.explode) : false,
    ...("allowReserved" in parameter && parameter.allowReserved && { allowReserved: true }),
    source: property,
  };
}

/** The properties that travel outside the body, such as headers, at any depth. */
function outsideBody(properties: readonly HttpProperty[]): ReadonlySet<ModelProperty> {
  const inBody = ["body", "bodyRoot", "bodyProperty", "multipartBody"];
  return new Set(
    properties.filter((item) => !inBody.includes(item.kind)).map((item) => item.property),
  );
}

function bodyType(body: HttpPayloadBody) {
  return body.bodyKind === "multipart" ? undefined : body.type;
}

function collectBody(
  program: Program,
  collector: TypeCollector,
  body: HttpPayloadBody,
  usage: string[],
  excluded: ReadonlySet<ModelProperty>,
): BodyModel {
  const contentTypes = [...body.contentTypes];
  switch (body.bodyKind) {
    case "file":
      return { kind: "file", isText: body.isText, contentTypes };
    case "multipart":
      return {
        kind: "multipart",
        contentTypes,
        parts: body.parts.map((part: HttpOperationPart, index) => {
          const partUsage = [...usage, part.name ?? `part${index + 1}`];
          return {
            name: part.name,
            body: collectBody(program, collector, part.body, partUsage, new Set()),
            optional: part.optional,
            multi: part.multi,
            headers: part.headers.map((header) =>
              headerParameter(program, collector, header.options.name, header.property, partUsage),
            ),
          };
        }),
      };
    case "single": {
      // An explicit `@body` is sent as written: nothing inside it moves elsewhere.
      const explicit = body.property !== undefined && isBody(program, body.property);
      return {
        kind: "single",
        type: explicit
          ? collector.reference(body.type, usage)
          : collector.body(body.type, usage, excluded),
        contentTypes,
      };
    }
  }
}
