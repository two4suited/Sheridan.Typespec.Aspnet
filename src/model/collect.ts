import {
  getAllTags,
  getFriendlyName,
  getSummary,
  getTags,
  isErrorModel,
  isList,
  getDiscriminatedUnion,
  isNullType,
  isVoidType,
  type Model,
  type ModelProperty,
  type Operation,
  type Program,
  type Type,
  type UnionVariant,
} from "@typespec/compiler";
import {
  getPatchOptions,
  getServers,
  isBody,
  isVisible,
  resolveRequestVisibility,
  Visibility,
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
import { getMergePatchSource } from "@typespec/http/experimental/merge-patch";
import { reportDiagnostic, StateKeys } from "../lib.js";
import { authorizationResolver, checkAuthorization } from "./authorization.js";
import {
  constraintsOf,
  defaultOf,
  constraintsOfType,
  documentation,
  encodingOf,
  heldConstraints,
  holdsSecret,
  isBuiltin,
  isExcluded,
  isSecretType,
  namespacePath,
  scalarOf,
  typeEncoding,
  TypeCollector,
  type BodyRule,
} from "./collect-types.js";
import { apiInfo, extensionsOf, externalDocsOf } from "./document-info.js";
import { exampleOf, operationExamples } from "./examples.js";
import { reportOutsideOperations } from "./outside.js";
import { readServices, serverUrl, versioned, type SnapshotVersion } from "./versions.js";
import type {
  ApiModel,
  AuthSchemeModel,
  BodyEncodingModel,
  EventModel,
  BodyModel,
  GroupModel,
  OperationModel,
  ParameterModel,
  ResponseModel,
  ServiceModel,
  TypeRef,
} from "./types.js";

// A spec that names operations imports the library, so it is installed whenever it is needed.
const streams = await import("@typespec/streams").catch(() => undefined);
const eventsLibrary = await import("@typespec/events").catch(() => undefined);
const sseLibrary = await import("@typespec/sse").catch(() => undefined);
const openapi = await import("@typespec/openapi").catch(() => undefined);

/** Reads a compiled program into the style-neutral model. Problems are reported as diagnostics. */
export function collectModel(program: Program): ApiModel {
  // Also said here, for a spec that does not import this library, which runs no validator.
  checkAuthorization(program);
  reportOutsideOperations(program);
  const collector = new TypeCollector(program);
  const authorize = authorizationResolver(program);
  const services = readServices(program).map(({ service, version }) => {
    collector.readFor(version?.ref);
    return collectService(program, collector, authorize, service, version);
  });
  return { services, types: collector.types };
}

function collectService(
  program: Program,
  collector: TypeCollector,
  authorize: ReturnType<typeof authorizationResolver>,
  service: HttpService,
  version: SnapshotVersion | undefined,
): ServiceModel {
  const authentication = resolveAuthentication(service);
  const servers = getServers(program, service.namespace) ?? [];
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
        name: getFriendlyName(program, container) ?? container.name,
        namespace: namespacePath(container.namespace),
        kind: container.kind === "Interface" ? "interface" : "namespace",
        ...(version && { version: version.ref }),
        operations: [],
        ...tagList(getAllTags(program, container)),
        source: container,
      };
      groups.set(container, group);
    }

    const auth =
      authentication.operationsAuth.get(operation.operation) ?? authentication.defaultAuth;
    // An operation from an interface declared elsewhere can take the service's `NoAuth` although
    // nothing around it allows anonymous calls. No server can offer that way to sign in.
    const authorization = authorize(operation.operation);
    const offersNone = auth.options.some(
      (option) => option.all.length === 1 && option.all[0].kind === "noAuth",
    );
    if (!authorization.anonymous && offersNone) {
      reportDiagnostic(program, { code: "unread-anonymous", target: operation.operation });
    }
    const name = group.name;
    const collected = collector.at(operation.operation, () =>
      collectOperation(program, collector, operation, name),
    );
    group.operations.push({
      ...(version ? versioned(program, collected, version, servers) : collected),
      ...authorization,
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
    ...apiInfo(program, service.namespace, version?.value),
    ...(version && { version: version.ref }),
    namespace: namespacePath(service.namespace),
    servers: servers.map((server) => ({
      url: version ? serverUrl(server, version) : server.url,
      ...(server.description && { description: server.description }),
    })),
    authSchemes: authentication.schemes.map(collectScheme),
    groups: [...groups.values()],
    source: service.namespace,
  };
}

function tagList(tags: readonly string[] | undefined) {
  return tags?.length ? { tags: [...tags] } : {};
}

function collectScheme(auth: HttpAuth): AuthSchemeModel {
  return {
    id: auth.id,
    type: auth.type,
    source: auth.model,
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
        // Merging operations' scopes can list one twice.
        scopes: [...new Map(flow.scopes.map((scope) => [scope.value, scope])).values()].map(
          ({ value, description }) => ({ value, ...(description && { doc: description }) }),
        ),
      })),
    }),
  };
}

function collectOperation(
  program: Program,
  collector: TypeCollector,
  operation: HttpOperation,
  group: string,
): Omit<OperationModel, "auth" | "anonymous" | "requirements"> {
  const name = getFriendlyName(program, operation.operation) ?? operation.operation.name;
  const usage = [group, name];
  const declared = operation.parameters.body;
  const body = sentBody(declared);
  const outsideRequest = outsideBody(operation.parameters.properties);
  const visibility = resolveRequestVisibility(program, operation.operation, operation.verb);
  const merge = body?.contentTypes.includes("application/merge-patch+json") ?? false;
  const request = {
    outside: outsideRequest,
    // A merge-patch model is already built for its purpose.
    visibility: merge ? undefined : visibility,
  };
  const requestBody = body && collectBody(program, collector, body, [...usage, "request"], request);
  if (merge && requestBody?.kind === "single") markPatch(program, collector, requestBody.type);
  const bodyOptional =
    requestBody !== undefined &&
    // Nothing can be sent where visibility leaves a body nothing to hold.
    ((body!.property?.optional ?? false) || holdsNothing(collector, requestBody));

  return {
    ...documentation(program, operation.operation),
    ...operationId(program, operation.operation),
    ...operationExamples(program, operation.operation),
    ...externalDocsOf(program, operation.operation),
    ...extensionsOf(program, operation.operation),
    ...(isList(program, operation.operation) && { paged: true }),
    ...bodySize(program, operation.operation),
    ...tagList(getTags(program, operation.operation)),
    ...(getSummary(program, operation.operation) && {
      summary: getSummary(program, operation.operation),
    }),
    name,
    verb: operation.verb,
    path: operation.path,
    uriTemplate: operation.uriTemplate,
    sharedRoute: isSharedRoute(program, operation.operation),
    implicitOptionality:
      operation.verb === "patch" &&
      Boolean(getPatchOptions(program, operation.operation)?.implicitOptionality),
    parameters: operation.parameters.parameters
      // The content type of a `void` body is not read, as in `@typespec/openapi3`.
      .filter((parameter) => !declared || body || !isContentType(parameter))
      .map((parameter) => {
        const collected = collectParameter(program, collector, parameter, usage);
        // A request with no body need not say what type it is.
        return bodyOptional && isContentType(parameter)
          ? { ...collected, optional: true }
          : collected;
      }),
    body: requestBody && {
      ...requestBody,
      optional: bodyOptional,
      ...(body!.property && withChecks(program, body!.property, merge)),
      ...(body!.property && {
        ...documentation(program, body!.property),
        name: body!.property.name,
      }),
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
      contents: response.responses
        .map(({ body, ...rest }) => ({ ...rest, body: sentBody(body) }))
        .map((content) => ({
          headers: Object.entries(content.headers ?? {}).map(([wireName, property]) =>
            headerParameter(program, collector, wireName, property, [...usage, "response"]),
          ),
          ...(content.body?.property?.optional && { bodyOptional: true }),
          ...(content.body?.property && {
            bodyDoc: documentation(program, content.body.property).doc,
            bodyName: content.body.property.name,
          }),
          body:
            content.body &&
            collectBody(program, collector, content.body, [...usage, "response"], {
              outside: outsideBody(content.properties),
              visibility: Visibility.Read,
            }),
        })),
    })),
    source: operation.operation,
  };
}

function operationId(program: Program, operation: Operation) {
  const id = openapi?.getOperationId(program, operation);
  return id === undefined ? {} : { operationId: id };
}

function bodySize(program: Program, operation: Operation) {
  const bytes: number | undefined = program.stateMap(StateKeys.maxRequestBodySize).get(operation);
  return bytes === undefined ? {} : { maxRequestBodySize: bytes };
}

function withEncoding(program: Program, property: ModelProperty) {
  const encoding = encodingOf(program, property);
  const constraints = constraintsOf(program, property);
  const held = heldConstraints(program, property.type);
  return {
    ...(encoding && { encoding }),
    ...(constraints && { constraints }),
    ...(held.length && { heldConstraints: held }),
  };
}

/** A date and time in a header is an HTTP date unless the spec says otherwise. */
function headerEncoding(program: Program, property: ModelProperty) {
  if (encodingOf(program, property)) return {};
  for (let scalar = scalarOf(program, property.type); scalar; scalar = scalar.baseScalar) {
    if (scalar.name === "utcDateTime" || scalar.name === "offsetDateTime") {
      return { encoding: { name: "rfc7231", wireType: "string" } };
    }
  }
  return {};
}

/** The constraints on a property, apart from its encoding. */
function withChecks(program: Program, property: ModelProperty, patch = false) {
  const constraints = constraintsOf(program, property);
  // A merge patch removes a value from a dictionary with `null`.
  const held = heldConstraints(program, property.type).filter(
    (limit) => !patch || !limit.removable,
  );
  return {
    ...(constraints && { constraints }),
    ...(held.length && { heldConstraints: held }),
  };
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
    ...headerEncoding(program, property),
    ...exampleOf(program, property),
    ...(holdsSecret(program, property) && { secret: true as const }),
    name: property.name,
    wireName,
    in: "header",
    type: collector.at(property, () =>
      collector.reference(property.type, [...usage, property.name]),
    ),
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
    ...(parameter.type === "header" && headerEncoding(program, property)),
    ...exampleOf(program, property),
    name: property.name,
    wireName: parameter.name,
    in: parameter.type,
    type: collector.at(property, () =>
      collector.reference(property.type, [...usage, property.name]),
    ),
    optional: property.optional,
    ...(property.defaultValue && defaultOf(program, property)),
    explode: "explode" in parameter ? Boolean(parameter.explode) : false,
    ...(parameter.type === "path" && parameter.style && { style: parameter.style }),
    ...("allowReserved" in parameter && parameter.allowReserved && { allowReserved: true }),
    source: property,
  };
}

const phases: [Visibility, string][] = [
  [Visibility.Create, "Create"],
  [Visibility.Update, "Update"],
  [Visibility.Delete, "Delete"],
  [Visibility.Query, "Query"],
];

/**
 * Marks a merge-patch model and the models it holds, except through arrays, which a patch
 * replaces whole.
 */
function markPatch(
  program: Program,
  collector: TypeCollector,
  ref: TypeRef,
  seen: Set<string> = new Set(),
): void {
  if (ref.kind === "nullable") return markPatch(program, collector, ref.type, seen);
  if (ref.kind === "record") return markPatch(program, collector, ref.value, seen);
  if (ref.kind === "array") return markReplaced(program, collector, ref.element, seen);
  if (ref.kind !== "named" || seen.has(ref.id)) return;
  seen.add(ref.id);
  const type = collector.types.get(ref.id);
  if (type?.kind === "union") {
    for (const variant of type.variants) markPatch(program, collector, variant.type, seen);
  }
  if (type?.kind !== "model") return;
  if (collector.isPolymorphic(type.source as Model)) {
    // TypeSpec patches the base of a hierarchy only; the models deriving from it are built here.
    if (type.base !== undefined) {
      reportDiagnostic(program, {
        code: "unsupported-type",
        format: { kind: "derived model in a merge-patch body" },
        target: type.source,
      });
      return;
    }
    collector.patchDerived(type);
    type.patch = true;
    for (const property of type.properties) markPatch(program, collector, property.type, seen);
    return;
  }
  // A base model is not rewritten for the patch, so its properties would lose their presence.
  if (type.base !== undefined) {
    reportDiagnostic(program, {
      code: "unsupported-type",
      format: { kind: "derived model in a merge-patch body" },
      target: type.source,
    });
    return;
  }
  type.patch = true;
  for (const property of type.properties) markPatch(program, collector, property.type, seen);
}

/**
 * Completes what a merge patch replaces whole, such as the models in a list. TypeSpec copies a
 * model of a hierarchy for the list without the models deriving from it, so they are copied here.
 */
function markReplaced(
  program: Program,
  collector: TypeCollector,
  ref: TypeRef,
  seen: Set<string>,
): void {
  if (ref.kind === "nullable") return markReplaced(program, collector, ref.type, seen);
  if (ref.kind === "record") return markReplaced(program, collector, ref.value, seen);
  if (ref.kind === "array") return markReplaced(program, collector, ref.element, seen);
  if (ref.kind !== "named" || seen.has(ref.id)) return;
  seen.add(ref.id);
  const type = collector.types.get(ref.id);
  if (type?.kind === "union") {
    for (const variant of type.variants) markReplaced(program, collector, variant.type, seen);
  }
  if (type?.kind !== "model") return;
  const source = type.source as Model;
  if (getMergePatchSource(program, source) !== undefined && collector.isPolymorphic(source)) {
    if (type.base === undefined) {
      collector.patchDerived(type, true);
    } else {
      reportDiagnostic(program, {
        code: "unsupported-type",
        format: { kind: "derived model in a list of a merge-patch body" },
        target: type.source,
      });
      return;
    }
  }
  for (const property of type.properties) markReplaced(program, collector, property.type, seen);
}

interface BodyContext {
  outside: ReadonlySet<ModelProperty>;
  visibility: Visibility | undefined;
}

function bodyRule(program: Program, context: BodyContext, explicit: boolean): BodyRule {
  const { outside, visibility } = context;
  const read = visibility === undefined || visibility === Visibility.Read;
  const phase = phases.filter(([flag]) => !read && (visibility! & flag) !== 0).map(([, n]) => n);
  return {
    phase: phase.join("Or") || undefined,
    omits: (property) =>
      // An explicit `@body` is sent as written: nothing inside it moves elsewhere.
      (!explicit && isExcluded(property, outside)) ||
      (visibility !== undefined && !isVisible(program, property, visibility)),
  };
}

/** The properties that travel outside the body, such as headers, at any depth. */
function outsideBody(properties: readonly HttpProperty[]): ReadonlySet<ModelProperty> {
  const inBody = ["body", "bodyRoot", "bodyProperty", "multipartBody"];
  return new Set(
    properties.filter((item) => !inBody.includes(item.kind)).map((item) => item.property),
  );
}

/** True for a body shape of a model that lost every property, its bases' among them. */
function holdsNothing(collector: TypeCollector, body: BodyModel): boolean {
  if (body.kind !== "single" || body.type.kind !== "named") return false;
  let type = collector.types.get(body.type.id);
  if (type?.kind !== "model" || !type.omitted?.length) return false;
  while (type?.kind === "model") {
    if (type.properties.length > 0 || type.additionalProperties !== undefined) return false;
    if (type.base === undefined) return true;
    type = collector.types.get(type.base);
  }
  return false;
}

/** `@body body: void` declares that nothing is sent, as it does for `@typespec/openapi3`. */
function sentBody(body: HttpPayloadBody | undefined) {
  return body?.bodyKind === "single" && isVoidType(body.type) ? undefined : body;
}

function isContentType(parameter: HttpOperationParameter) {
  return parameter.type === "header" && parameter.name.toLowerCase() === "content-type";
}

function bodyType(body: HttpPayloadBody) {
  return body.bodyKind === "multipart" ? undefined : body.type;
}

type SingleBody = Extract<HttpPayloadBody, { bodyKind: "single" }>;

/** A body, or one value of a stream, with the property that declares it, when there is one. */
type SentValue = Pick<SingleBody, "type" | "property" | "contentTypes">;

/** The encoding of a body that is not a model, from its property or else its type. */
function wholeEncoding(program: Program, body: SentValue) {
  return body.property ? encodingOf(program, body.property) : typeEncoding(program, body.type);
}

/**
 * True for a `@discriminated` union in an envelope whose content type is not named. It is always
 * sent as a JSON object, though TypeSpec also lists the content types of its cases, such as
 * `text/plain` for a string (ADR 0123).
 */
function isEnveloped(program: Program, body: HttpPayloadBody) {
  if (body.bodyKind !== "single" || body.contentTypeProperty) return false;
  const type = withoutNull(body.type);
  if (type.kind !== "Union") return false;
  return getDiscriminatedUnion(program, type)[0]?.options.envelope === "object";
}

/** The type a union with `null` holds, when it holds one other. */
function withoutNull(type: Type): Type {
  if (type.kind !== "Union") return type;
  const others = [...type.variants.values()].filter((variant) => !isNullType(variant.type));
  return others.length === 1 && type.variants.size > 1 ? others[0].type : type;
}

/**
 * The encoding of the dates, durations, bytes, numbers or booleans that a body holds outside any
 * model, when they are not written that way without one (ADR 0131).
 */
function bodyEncoding(program: Program, body: SentValue): BodyEncodingModel | undefined {
  // A model's properties declare their own.
  let scalar = scalarOf(program, body.type);
  const source = body.property ?? scalar;
  while (scalar?.baseScalar && !isBuiltin(scalar)) scalar = scalar.baseScalar;
  const encoding = scalar && wholeEncoding(program, body);
  if (!scalar || !encoding) return undefined;
  const types = body.contentTypes.map((type) => type.split(";")[0].trim().toLowerCase());
  const plain = types.every((type) => type === "text/plain");
  // A body that is only bytes is sent as it is, also as XML, unless it is plain text or JSON.
  const alone = scalar.name === "bytes" && withoutNull(body.type).kind === "Scalar";
  if (alone && !plain && !types.some((type) => /[/+]json$/.test(type))) return undefined;
  // The JSON settings write these so (ADR 0115). Base64 is how .NET writes bytes, but not as text.
  const usual: Record<string, string> = {
    utcDateTime: "rfc3339",
    offsetDateTime: "rfc3339",
    unixTimestamp32: "rfc3339",
    duration: "ISO8601",
    ...(!plain && { bytes: "base64" }),
  };
  const known = usual[scalar.name];
  if (known && encoding.wireType === "string" && encoding.name === known) return undefined;
  return { scalar: scalar.name, encoding, source: source! };
}

function collectBody(
  program: Program,
  collector: TypeCollector,
  body: HttpPayloadBody,
  usage: string[],
  context: BodyContext,
): BodyModel {
  const contentTypes = isEnveloped(program, body) ? ["application/json"] : [...body.contentTypes];
  switch (body.bodyKind) {
    case "file":
      return { kind: "file", isText: body.isText, contentTypes };
    case "multipart":
      return {
        kind: "multipart",
        contentTypes,
        parts: body.parts.map((part: HttpOperationPart, index) => {
          const partUsage = [...usage, part.name ?? `part${index + 1}`];
          const inside = { outside: new Set<ModelProperty>(), visibility: context.visibility };
          const value = part.body.bodyKind === "single" ? part.body : undefined;
          const constraints = value
            ? value.property
              ? constraintsOf(program, value.property)
              : constraintsOfType(program, value.type)
            : undefined;
          const held = value ? heldConstraints(program, value.type) : [];
          return {
            name: part.name,
            ...(((part.partKind === "model" && holdsSecret(program, part.property)) ||
              (value && isSecretType(program, value.type))) && { secret: true as const }),
            body: collectBody(program, collector, part.body, partUsage, inside),
            ...(constraints && { constraints }),
            ...(held.length && { heldConstraints: held }),
            optional: part.optional,
            multi: part.multi,
            headers: part.headers.map((header) =>
              headerParameter(program, collector, header.options.name, header.property, partUsage),
            ),
          };
        }),
      };
    case "single": {
      // The body of a stream is the string or bytes that it is sent as, so the type it streams is
      // found on the model that holds the body.
      const stream = streamOf(program, body);
      if (stream && contentTypes.every(isStreamType)) {
        return collectStream(program, collector, stream, contentTypes, usage, context);
      }
      const explicit = body.property !== undefined && isBody(program, body.property);
      const read = () => collector.body(body.type, usage, bodyRule(program, context, explicit));
      const encoded = bodyEncoding(program, { ...body, contentTypes });
      return {
        kind: "single",
        type: body.property ? collector.at(body.property, read) : read(),
        contentTypes,
        ...(encoded && { encoded }),
      };
    }
  }
}

const streamTypes = ["application/jsonl", "application/x-ndjson", "text/event-stream"];

function isStreamType(contentType: string): boolean {
  return streamTypes.includes(contentType.split(";")[0].trim().toLowerCase());
}

/** The type that a stream streams, or undefined where the body is not one. */
function streamOf(program: Program, body: SingleBody): Type | undefined {
  const holder = body.property?.model;
  if (!holder || !streams?.isStream(program, holder)) return undefined;
  return streams.getStreamOf(program, holder);
}

/** A stream of JSON Lines or of server-sent events (ADR 0177). */
function collectStream(
  program: Program,
  collector: TypeCollector,
  streamed: Type,
  contentTypes: string[],
  usage: string[],
  context: BodyContext,
): BodyModel {
  const rule = bodyRule(program, context, false);
  if (!contentTypes.some((type) => type.toLowerCase().startsWith("text/event-stream"))) {
    // Each line is JSON, whatever the content type of the stream.
    const encoded = bodyEncoding(program, { type: streamed, contentTypes: ["application/json"] });
    return {
      kind: "stream",
      protocol: "jsonl",
      contentTypes,
      element: collector.body(streamed, usage, rule),
      ...(encoded && { encoded }),
      source: streamed,
    };
  }

  // The cases of the events: a union with a case for each, named for the `event:` it sends.
  const events: EventModel[] = [];
  const cases =
    streamed.kind === "Union"
      ? [...streamed.variants.values()]
      : [{ name: undefined, type: streamed }];
  for (const found of cases) {
    const name = typeof found.name === "string" ? found.name : undefined;
    const variant = found as UnionVariant;
    const kind = found.type;
    const described = "kind" in found && found.kind === "UnionVariant" ? variant : undefined;
    const contentType =
      (described && eventsLibrary?.getContentType(program, described)) ??
      (kind.kind === "String" ? "text/plain" : "application/json");
    const terminal = Boolean(described && sseLibrary?.isTerminalEvent(program, described));
    const doc = described ? documentation(program, described).doc : undefined;
    const base = { name, contentType, terminal, ...(doc && { doc }) };
    if (kind.kind === "String") {
      events.push({ ...base, text: kind.value });
      continue;
    }

    // A case whose model has a property marked `@data` sends only that.
    const dataProperty =
      kind.kind === "Model"
        ? [...kind.properties.values()].find((property) =>
            eventsLibrary?.isEventData(program, property),
          )
        : undefined;
    const sentType = dataProperty ? dataProperty.type : kind;
    const dataType = dataProperty && eventsLibrary?.getContentType(program, dataProperty);
    const encoded = bodyEncoding(program, {
      type: sentType,
      property: dataProperty,
      contentTypes: [dataType ?? contentType],
    });
    events.push({
      ...base,
      ...(dataType && { contentType: dataType }),
      type: collector.body(sentType, [...usage, name ?? "message"], rule),
      ...(encoded && { encoded }),
      ...(dataProperty && { dataProperty: dataProperty.name }),
    });
  }
  return {
    kind: "stream",
    protocol: "sse",
    contentTypes,
    events,
    ...(streamed.kind === "Union" && streamed.name && { eventsName: streamed.name }),
    source: streamed,
  };
}
