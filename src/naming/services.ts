import { NoTarget, type Program, type Type } from "@typespec/compiler";
import { reportDiagnostic } from "../lib.js";
import type {
  ApiModel,
  GroupModel,
  OperationModel,
  ParameterModel,
  ResponseContentModel,
  ResponseModel,
  TypeRef,
} from "../model/types.js";
import { parameterName, pascalCase } from "./identifiers.js";

export interface CaseName {
  name: string;
  response: ResponseModel;
  content: ResponseContentModel;
  /** The property for each header, in the order of `content.headers`. */
  headers: string[];
}

export interface OperationName {
  operation: OperationModel;
  method: string;
  /** The result union, declared in the interface's namespace. */
  result: { name: string; file: string };
  /** Method parameters for `operation.parameters`, in order. */
  parameters: string[];
  /** The method parameter for the request body, when there is one. */
  body: string | undefined;
  cancellation: string;
  cases: CaseName[];
  /** The type holding the parts of a multipart body, and the property for each part in order. */
  parts?: { type: { name: string; file: string }; reader: string; members: string[] };
  /** The type of the events of a stream of them, its writer, and the case of each event. */
  events?: {
    type: { name: string; file: string };
    writer: string;
    namespace: string;
    members: string[];
  };
}

export interface ServiceName {
  group: GroupModel;
  /** Set when the interface holds the one operation of a handler. */
  handler?: true;
  namespace: string;
  name: string;
  file: string;
  operations: OperationName[];
  endpoints: EndpointsName;
}

/** The class mapping the routes of a group, or its controller, and the names inside it. */
export interface EndpointsName {
  name: string;
  file: string;
  /** The extension method mapping the group, which a controller does not have. */
  map: string;
  /** The handler for each of `operations`, in order. */
  handlers: string[];
}

const statusNames: Record<number, string> = Object.fromEntries(
  (
    "200 Ok,201 Created,202 Accepted,203 NonAuthoritativeInformation,204 NoContent," +
    "205 ResetContent,206 PartialContent,207 MultiStatus,300 MultipleChoices," +
    "301 MovedPermanently,302 Found,303 SeeOther,304 NotModified,307 TemporaryRedirect," +
    "308 PermanentRedirect,400 BadRequest,401 Unauthorized,402 PaymentRequired,403 Forbidden," +
    "404 NotFound,405 MethodNotAllowed,406 NotAcceptable,408 RequestTimeout,409 Conflict," +
    "410 Gone,411 LengthRequired,412 PreconditionFailed,413 PayloadTooLarge," +
    "415 UnsupportedMediaType,416 RangeNotSatisfiable,417 ExpectationFailed," +
    "422 UnprocessableEntity,423 Locked,424 FailedDependency,428 PreconditionRequired," +
    "429 TooManyRequests,451 UnavailableForLegalReasons,500 InternalServerError," +
    "501 NotImplemented,502 BadGateway,503 ServiceUnavailable,504 GatewayTimeout"
  )
    .split(",")
    .map((entry) => entry.split(" ")),
);

/** The name of the case for a response status. */
function statusName(status: ResponseModel["status"]): string {
  if (status === "default") return "Default";
  if (typeof status === "number") return statusNames[status] ?? `Status${status}`;
  const { start, end } = status;
  const whole = end === start + 99 && start % 100 === 0;
  const kind = ["", "Informational", "Success", "Redirection", "ClientError", "ServerError"];
  return (whole && kind[start / 100]) || `Status${start}To${end}`;
}

// Names a record already has, which a member cannot take.
const recordMembers = [
  "Clone",
  "Deconstruct",
  "EqualityContract",
  "Equals",
  "GetHashCode",
  "GetType",
  "PrintMembers",
  "ToString",
];

/** Chooses distinct names, numbering one only when it is taken, which is reported. */
function chooser(program: Program, taken: Iterable<string> = []) {
  const used = new Set([...taken].map((name) => name.toLowerCase()));
  return (wanted: string, target: Type | undefined): string => {
    let name = wanted;
    for (let number = 2; used.has(name.toLowerCase()); number++) name = `${wanted}${number}`;
    if (name !== wanted) {
      reportDiagnostic(program, {
        code: "name-collision",
        format: { name: wanted, used: name },
        target: target ?? NoTarget,
      });
    }
    used.add(name.toLowerCase());
    return name;
  };
}

/** What a response body is called, to tell apart the cases of one status. */
function bodyName(types: (ref: TypeRef) => string, content: ResponseContentModel): string {
  const body = content.body;
  if (!body) return "Empty";
  return body.kind === "single" ? types(body.type) : pascalCase(body.kind);
}

/** One case for each response, or for each different content of a status. */
function caseNames(
  program: Program,
  operation: OperationModel,
  union: string,
  describe: (ref: TypeRef) => string,
): CaseName[] {
  const choose = chooser(program, ["Value", union]);
  return operation.responses.flatMap((response) => {
    // Contents that differ only in content type are one outcome.
    const different = new Map<string, ResponseContentModel>();
    for (const content of response.contents) {
      const key = JSON.stringify([
        content.body?.kind === "single"
          ? content.body.type
          : content.body?.kind === "stream"
            ? // Two streams of one status are two cases, as a protocol and what it holds tell them apart.
              [
                "stream",
                content.body.protocol,
                content.body.element,
                // Without the spec's own types, which hold themselves.
                content.body.events?.map(({ encoded, ...event }) => [event, encoded?.encoding]),
              ]
            : content.body?.kind,
        content.bodyOptional ?? false,
        content.headers.map((h) => [h.name, h.wireName, h.type, h.optional]),
      ]);
      if (!different.has(key)) different.set(key, content);
    }
    const status = statusName(response.status);
    const contents = [...different.values()];
    const byBody = contents.map((content) =>
      contents.length > 1 ? `${status}${bodyName(describe, content)}` : status,
    );
    return contents.map((content, index) => {
      // Contents with the same body differ in their headers, which then name them.
      const shared = byBody.filter((name) => name === byBody[index]).length > 1;
      const headersName = content.headers.map((header) => pascalCase(header.name)).join("And");
      const wanted = shared && headersName ? `${byBody[index]}With${headersName}` : byBody[index];
      const name = choose(wanted, operation.source);
      const own = [name, "Body", "StatusCode", ...recordMembers];
      const members = chooser(program);
      const headers = content.headers.map((header: ParameterModel) => {
        const member = pascalCase(header.name);
        return members(own.includes(member) ? `${member}Header` : member, header.source);
      });
      return { name, response, content, headers };
    });
  });
}

/**
 * Names the service interfaces, their methods and their result unions. `claim` takes a type name in
 * a namespace, avoiding every name already used there. With `handlers`, each operation has an
 * interface of its own, with one method, as if it were a group of one.
 */
export function nameServices(
  program: Program,
  model: ApiModel,
  rootNamespace: string,
  namespaceOf: (group: GroupModel) => string[],
  claim: (relative: string[], wanted: string, target: Type) => { name: string; file: string },
  describe: (ref: TypeRef) => string,
  style: "minimal" | "controllers" = "minimal",
  serviceStyle: "service" | "handlers" = "service",
): ServiceName[] {
  const handlers = serviceStyle === "handlers";
  const services = model.services.flatMap((service) =>
    service.groups.flatMap((group) => {
      const relative = namespaceOf(group);
      // Operations outside any namespace have a group without a name.
      const groupName = pascalCase(group.name || rootNamespace.split(".").at(-1)!);
      const namespace = [rootNamespace, ...relative].join(".");
      const nameOperations = (
        operations: OperationModel[],
        method: (wanted: string, target: Type | undefined) => string,
        methodOf: (operation: OperationModel) => string,
      ) =>
        operations.map((operation): OperationName => {
          const result = claim(
            relative,
            `${groupName}${pascalCase(operation.name)}Result`,
            operation.source,
          );
          const partsOf = operation.body?.kind === "multipart" ? operation.body.parts : undefined;
          const partsType =
            partsOf &&
            claim(relative, `${groupName}${pascalCase(operation.name)}Parts`, operation.source);
          // Taken like a type, so that nothing of the spec has the name of the reader.
          const reader =
            partsType && claim(relative, `${partsType.name}Reader`, operation.source).name;
          // The properties of the parts of one body, which a record does not give the names it has,
          // nor its own.
          const partMember = chooser(program, [
            ...recordMembers,
            ...(partsType ? [partsType.name] : []),
          ]);
          const parts = partsOf &&
            partsType &&
            reader && {
              type: partsType,
              reader,
              members: partsOf.map((part, index) =>
                partMember(pascalCase(part.name ?? `part${index + 1}`), operation.source),
              ),
            };
          // The events of a stream are a union of their own, with a writer of them.
          const stream = operation.responses
            .flatMap((response) => response.contents)
            .map((content) => content.body)
            .find((body) => body?.kind === "stream" && body.protocol === "sse");
          const eventsType =
            stream?.kind === "stream" && stream.events
              ? claim(relative, `${groupName}${pascalCase(operation.name)}Event`, operation.source)
              : undefined;
          const eventsWriter =
            eventsType && claim(relative, `${eventsType.name}Writer`, operation.source).name;
          const eventMember = chooser(program, [
            ...recordMembers,
            // What a union has, and what a case with a value has.
            "Value",
            "HasValue",
            "Data",
            // What every case has besides its data (ADR 0179).
            "Id",
            "Retry",
            ...(eventsType ? [eventsType.name] : []),
          ]);
          const events =
            eventsType && eventsWriter && stream?.kind === "stream" && stream.events
              ? {
                  type: eventsType,
                  writer: eventsWriter,
                  namespace,
                  members: stream.events.map((event, index) =>
                    eventMember(
                      pascalCase(
                        event.name ??
                          (event.text
                            ?.replace(/[^A-Za-z0-9]+/g, " ")
                            .trim()
                            .toLowerCase() ||
                            "message"),
                      ) || `Event${index + 1}`,
                      operation.source,
                    ),
                  ),
                }
              : undefined;
          const parameter = chooser(program);
          // The token keeps its usual name; an input of the same name is renamed.
          const cancellation = parameter("cancellationToken", operation.source);
          const parameters = operation.parameters.map((input) =>
            parameter(parameterName(input.name), input.source),
          );
          const body =
            operation.body &&
            parameter(parameterName(operation.body.name ?? "body"), operation.source);
          return {
            operation,
            method: method(methodOf(operation), operation.source),
            result,
            parameters,
            body,
            cancellation,
            cases: caseNames(program, operation, result.name, describe),
            ...(parts && { parts }),
            ...(events && { events }),
          };
        });
      if (handlers) {
        return group.operations.map((operation) => {
          const { name, file } = claim(
            relative,
            `I${groupName}${pascalCase(operation.name)}Handler`,
            operation.source,
          );
          const operations = nameOperations([operation], chooser(program), () => "HandleAsync");
          return { group, namespace, name, file, operations, relative, groupName, handler: true };
        });
      }
      const { name, file } = claim(relative, `I${groupName}Service`, group.source);
      const operations = nameOperations(
        group.operations,
        chooser(program),
        (operation) => `${pascalCase(operation.name)}Async`,
      );
      return [{ group, namespace, name, file, operations, relative, groupName, handler: false }];
    }),
  );
  // Claimed last, so that no interface or result depends on the names of the endpoints.
  return services.map(({ relative, groupName, handler: single, ...service }): ServiceName => {
    const controllers = style === "controllers";
    const suffix = controllers ? "Controller" : "Endpoints";
    const own = single ? pascalCase(service.operations[0].operation.name) : "";
    const claimed = claim(
      relative,
      `${groupName}${own}${suffix}`,
      single ? service.operations[0].operation.source : service.group.source,
    );
    const map = `Map${claimed.name}`;
    // A controller's actions must not take the name of a method of its base class.
    const handler = chooser(program, [
      claimed.name,
      ...(controllers ? ["TryUpdateModelAsync"] : [map]),
    ]);
    // A handler interface names its method alike everywhere, so the action takes the operation's.
    const handlers = service.operations.map((o) =>
      handler(single ? `${pascalCase(o.operation.name)}Async` : o.method, o.operation.source),
    );
    return {
      ...service,
      ...(single && { handler: true }),
      endpoints: { ...claimed, map, handlers },
    };
  });
}
