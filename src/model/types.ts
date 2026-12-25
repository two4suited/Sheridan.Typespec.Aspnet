// The style-neutral description of an API that every renderer reads (ADR 0029). It holds no C#
// and no Alloy types. `source` links back to TypeSpec and is only for pointing diagnostics.
import type { Type } from "@typespec/compiler";

export interface Documented {
  doc?: string;
  /** Deprecation message. */
  deprecated?: string;
}

/** Key of a declaration in `ApiModel.types`. */
export type TypeId = string;

/** A value from an `@example` or `@opExample`, by the names of the spec rather than of the wire. */
export type Sample =
  | { kind: "string"; value: string }
  /** The digits, so that large and precise numbers stay exact. */
  | { kind: "number"; text: string }
  | { kind: "boolean"; value: boolean }
  | { kind: "null" }
  | { kind: "array"; items: Sample[] }
  | { kind: "object"; properties: [name: string, value: Sample][] }
  /** An enum member, with the value it stands for. */
  | { kind: "member"; name: string; value?: string | number };

export type TypeRef =
  /** A built-in scalar, such as "int32". */
  | { kind: "scalar"; name: string }
  /** A model, enum, union or custom scalar declared in the type table. */
  | { kind: "named"; id: TypeId }
  | { kind: "array"; element: TypeRef }
  | { kind: "record"; value: TypeRef }
  | { kind: "tuple"; elements: TypeRef[] }
  | { kind: "nullable"; type: TypeRef }
  /** `text` holds the digits of a number too large or precise for `value`. */
  | { kind: "literal"; value: string | number | boolean; text?: string }
  /** One member of an enum, used as a type. */
  | { kind: "enumMember"; enum: TypeId; member: string }
  | { kind: "null" }
  /** The spec says `unknown`. */
  /** `refused` marks a type that cannot be generated and has been reported. */
  | { kind: "unknown"; refused?: true };

/** How `@encode` says a scalar is written on the wire. */
export interface EncodingModel {
  /** Such as "rfc7231" or "seconds"; undefined when only the wire type changes. */
  name?: string;
  /** Built-in scalar used on the wire, such as "string" or "int64". */
  wireType: string;
}

/** Limits on what a list, dictionary or union holds. */
export interface HeldConstraint {
  /** The lists and dictionaries from the value to what is limited; 0 for the value of a union. */
  depth: number;
  constraints: Constraints;
  /** The built-in scalar at the root of what is limited, when it is a scalar. */
  builtin?: string;
  /** Set when a list is limited. */
  list?: true;
  /** Set within a union, whose cases are told apart by their types. */
  union?: true;
  /** Set within a union with several cases holding lists, whose counts nothing tells apart. */
  severalLists?: true;
  /** Set for what a type holding itself holds again, at depths that have no end. */
  deeper?: true;
  /** Set where the spec allows no `null` among the values, which C# could hold there. */
  notNull?: true;
  /** Set with `notNull` for values that a merge patch removes from a dictionary with `null`. */
  removable?: true;
}

/** Limits a value must meet. Numbers are text, so that large and decimal limits stay exact. */
export interface Constraints {
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  patternMessage?: string;
  format?: string;
  minItems?: number;
  maxItems?: number;
  minValue?: string;
  maxValue?: string;
  minValueExclusive?: string;
  maxValueExclusive?: string;
}

export interface PropertyModel extends Documented {
  name: string;
  /** Name in JSON, after `@encodedName`. */
  wireName: string;
  type: TypeRef;
  optional: boolean;
  default?: unknown;
  /** True when `default` holds a number too large to hold exactly, or a list of them, as text. */
  largeDefault?: true;
  encoding?: EncodingModel;
  constraints?: Constraints;
  example?: Sample;
  /** Constraints on what an array, dictionary or union property holds. */
  heldConstraints?: HeldConstraint[];
  /** Lifecycle phases the property is visible in, such as "Read" and "Create". */
  visibility: string[];
  /** Set for a `@secret` value, which `ToString()` does not print. */
  secret?: true;
  source: Type;
}

interface DeclarationBase extends Documented {
  /** Set for a type read for one version of a service. */
  version?: VersionRef;
  id: TypeId;
  /** Undefined for types written inline. */
  name: string | undefined;
  namespace: string[];
  /** Arguments of a template instance such as `Page<Widget>`, including values. */
  templateArguments: (TypeRef | { kind: "value"; value: unknown })[];
  /** True when `name` was set by `@friendlyName`. */
  friendlyName?: boolean;
  /** Where the type was first used, for naming inline types, such as ["Widgets", "read"]. */
  usage: string[];
  example?: Sample;
  source: Type;
}

export interface ModelDeclaration extends DeclarationBase {
  kind: "model";
  /** The `@summary` of the model, which is its title in the served document. */
  title?: string;
  base?: TypeId;
  /** Declared properties, without inherited ones. */
  properties: PropertyModel[];
  /** Value type of properties beyond the declared ones. */
  additionalProperties?: TypeRef;
  /** The `@encode` of the scalar the additional properties hold. */
  additionalEncoding?: EncodingModel;
  /** Constraints on those values, at any depth from the dictionary that holds them. */
  additionalConstraints?: HeldConstraint[];
  /** Property naming the concrete type among those derived from this one. */
  discriminator?: string;
  /** True for `@error` models. */
  isError: boolean;
  /**
   * Set on a model's body shape: the names of properties left out because they travel outside the
   * body, such as in headers.
   */
  omitted?: string[];
  /** Set with `omitted` for a request shape, such as "Create". */
  phase?: string;
  /** True for a merge-patch body, whose properties can be absent, set or cleared. */
  patch?: boolean;
}

export interface EnumDeclaration extends DeclarationBase {
  kind: "enum";
  members: (Documented & { name: string; value: string | number; source?: Type })[];
}

/** A case of a union. */
export type VariantModel = Documented & { name: string | undefined; type: TypeRef; source?: Type };

export interface UnionDeclaration extends DeclarationBase {
  kind: "union";
  variants: VariantModel[];
  /** Set on a union's body shape, whose cases are body shapes. */
  omitted?: string[];
  /** Set with `omitted` for a request shape, such as "Create". */
  phase?: string;
  /** Set for `@discriminated` unions. */
  discriminator?: { property: string; envelope: "object" | "none"; envelopeProperty: string };
}

export interface ScalarDeclaration extends DeclarationBase {
  kind: "scalar";
  /** The scalar this derives from directly. */
  base?: TypeRef;
  /** The built-in scalar at the root of the chain, when there is one. */
  builtin: string | undefined;
}

export type TypeDeclaration =
  ModelDeclaration | EnumDeclaration | UnionDeclaration | ScalarDeclaration;

export type ParameterLocation = "path" | "query" | "header" | "cookie";

export interface ParameterModel extends Documented {
  name: string;
  wireName: string;
  in: ParameterLocation;
  type: TypeRef;
  optional: boolean;
  default?: unknown;
  /** True when `default` holds a number too large to hold exactly, or a list of them, as text. */
  largeDefault?: true;
  /** For arrays and objects in the query or path: one item per name rather than a joined value. */
  explode: boolean;
  /** How a path parameter is written into the route: `{x}`, `{.x}`, `{;x}` or `{/x}`. */
  style?: "simple" | "label" | "matrix" | "path" | "fragment";
  encoding?: EncodingModel;
  constraints?: Constraints;
  /** Constraints on what an array parameter holds. */
  heldConstraints?: HeldConstraint[];
  example?: Sample;
  /** Path parameters whose reserved characters, such as "/", are not escaped. */
  allowReserved?: boolean;
  /** Set for a `@secret` value, which a record does not print. */
  secret?: true;
  source: Type;
}

export interface PartModel {
  /** Undefined for unnamed parts of a tuple body. */
  name: string | undefined;
  body: BodyModel;
  optional: boolean;
  /** True when the part may repeat. */
  multi: boolean;
  /** Set for a `@secret` value, which `ToString()` does not print. */
  secret?: true;
  headers: ParameterModel[];
  /** What the value of the part must meet, where the part holds a value. */
  constraints?: Constraints;
  heldConstraints?: HeldConstraint[];
}

/**
 * How the values of a body that is not a model are written, when its `@encode` differs from how
 * they are written without one.
 */
export interface BodyEncodingModel {
  /** The built-in scalar the body holds, itself or in a list or dictionary. */
  scalar: string;
  encoding: EncodingModel;
  source: Type;
}

export type BodyModel =
  | { kind: "single"; type: TypeRef; contentTypes: string[]; encoded?: BodyEncodingModel }
  | { kind: "file"; isText: boolean; contentTypes: string[] }
  | { kind: "multipart"; parts: PartModel[]; contentTypes: string[] }
  | StreamBody;

/** A case of a stream of server-sent events, which an `@events` union lists. */
export interface EventModel {
  /** The name of the union's case, which is the `event:` of the SSE message. None is "message". */
  name: string | undefined;
  /** What the data holds, when it is a value. A string that is a case of its own has none. */
  type?: TypeRef;
  encoded?: BodyEncodingModel;
  /** The text that a case of a literal sends as its data. */
  text?: string;
  /** How the data is written: `application/json` or `text/plain`. */
  contentType: string;
  /** True when the client should disconnect after the event. */
  terminal: boolean;
  /** The property of the case's model that is the data, where one is marked `@data`. */
  dataProperty?: string;
  doc?: string;
}

/** A body of many values, sent one after another: JSON Lines, or server-sent events. */
export interface StreamBody {
  kind: "stream";
  protocol: "jsonl" | "sse";
  contentTypes: string[];
  /** The type of each line of JSON Lines. */
  element?: TypeRef;
  encoded?: BodyEncodingModel;
  /** The cases of the events, for server-sent events. */
  events?: EventModel[];
  /** The union that lists the events, for server-sent events. */
  eventsName?: string;
  source: Type;
}

export interface ResponseContentModel {
  headers: ParameterModel[];
  /** Undefined when the response has no body. */
  body: BodyModel | undefined;
  /** True when the body may be left out. */
  bodyOptional?: boolean;
  bodyDoc?: string;
  /** The name of the property declaring the body, when there is one. */
  bodyName?: string;
}

export interface ResponseModel extends Documented {
  status: number | { start: number; end: number } | "default";
  /** True when the response type is an `@error` model. */
  isError: boolean;
  contents: ResponseContentModel[];
}

/** What a caller must have: one of the values, or for a claim with none, the claim. */
export interface RequirementModel {
  kind: "role" | "policy" | "claim" | "scope";
  /** The type of a claim. */
  claim?: string;
  values: string[];
}

/** One way to be authenticated: every requirement must be met. */
export interface AuthOptionModel {
  requirements: { scheme: string; scopes: string[] }[];
}

export interface AuthSchemeModel extends Documented {
  id: string;
  type: "http" | "apiKey" | "oauth2" | "openIdConnect" | "noAuth";
  /** HTTP scheme, such as "Bearer". */
  scheme?: string;
  /** Where an API key is read from. */
  in?: "header" | "query" | "cookie";
  /** Name of the header, query parameter or cookie holding an API key. */
  name?: string;
  openIdConnectUrl?: string;
  flows?: {
    type: string;
    authorizationUrl?: string;
    tokenUrl?: string;
    refreshUrl?: string;
    scopes: { value: string; doc?: string }[];
  }[];
  source: Type;
}

/** The API version a group of operations, or a type, was read for. */
export interface VersionRef {
  /** The name of the member of the version enum. */
  name: string;
  /** The part of the namespace that stands for the version, which no other version has. */
  part: string;
  /** The namespace of the versioned service. */
  service: string[];
}

/** How a request says which version it is for (ADR 0105). */
export interface OperationVersion {
  /** The value a request names the version by, such as "v1" or "2024-01-01". */
  value: string;
  /** The query values and headers declared with the version enum, which must hold `value`. */
  required: { in: "query" | "header"; name: string }[];
  /** True when only the server path says it, which routes may not be able to start with. */
  server: boolean;
  /** True when the spec says nowhere how the version is sent, so the route starts with it. */
  prefix: boolean;
}

export interface OperationModel extends Documented {
  /** The `@operationId` of the spec, which names the operation in the served document. */
  operationId?: string;
  name: string;
  /** Set for operations of a versioned service. */
  version?: OperationVersion;
  verb: "get" | "put" | "post" | "patch" | "delete" | "head";
  /** Route, such as "/widgets/{id}". */
  path: string;
  uriTemplate: string;
  /** The largest request body in bytes, from `@maxRequestBodySize`. */
  maxRequestBodySize?: number;
  /** The `@externalDocs` of the operation. */
  externalDocs?: ExternalDocsModel;
  /** The `@extension` values of the operation. */
  extensions?: DocumentExtension[];
  /** True for an operation marked `@list`, which returns one page of a list. */
  paged?: boolean;
  /** True when other operations share this verb and route, and must be told apart. */
  sharedRoute: boolean;
  /** For PATCH: true when every property is treated as optional. */
  implicitOptionality: boolean;
  parameters: ParameterModel[];
  /** `name` is the TypeSpec name of the body parameter, when the spec declares one. */
  body:
    | (BodyModel & {
        optional: boolean;
        name?: string;
        doc?: string;
        constraints?: Constraints;
        heldConstraints?: HeldConstraint[];
      })
    | undefined;
  responses: ResponseModel[];
  /** Alternatives, any one of which is enough. Empty when the spec says nothing. */
  auth: AuthOptionModel[];
  /** True when a caller need not sign in, as the spec allows `NoAuth` here. */
  anonymous: boolean;
  /** Every one must be met by the caller (ADR 0092). Empty when anonymous. */
  requirements: RequirementModel[];
  /** What each `@opExample` returns. */
  examples?: Sample[];
  /** The `@summary` of the operation. */
  summary?: string;
  /** Names given by `@tag` on the operation itself. */
  tags?: string[];
  source: Type;
}

/** The operations of one TypeSpec interface, or those declared directly in a namespace. */
export interface GroupModel extends Documented {
  name: string;
  namespace: string[];
  kind: "interface" | "namespace";
  version?: VersionRef;
  operations: OperationModel[];
  /** Names given by `@tag` on the group and the namespaces around it. */
  tags?: string[];
  source: Type;
}

export interface ExternalDocsModel {
  url: string;
  description?: string;
}

/** An `x-` member of the document, with its value as JSON. */
export interface DocumentExtension {
  name: string;
  json: string;
}

/** A tag of `@tagMetadata`. */
export interface TagModel {
  name: string;
  description?: string;
  summary?: string;
  parent?: string;
  kind?: string;
  externalDocs?: ExternalDocsModel;
  extensions?: DocumentExtension[];
}

/** What the spec says of a service that only the served document shows. */
export interface ApiInfo {
  title?: string;
  version?: string;
  summary?: string;
  description?: string;
  termsOfService?: string;
  contact?: { name?: string; url?: string; email?: string; extensions?: DocumentExtension[] };
  license?: { name: string; url?: string; identifier?: string; extensions?: DocumentExtension[] };
  externalDocs?: ExternalDocsModel;
  /** Extensions of the document itself. */
  extensions?: DocumentExtension[];
  infoExtensions?: DocumentExtension[];
  tags?: TagModel[];
}

export interface ServiceModel extends Documented {
  info?: ApiInfo;
  /** Set for one version of a versioned service, which is a service of its own (ADR 0020). */
  version?: VersionRef;
  /** Empty for operations outside any named namespace, whose group then has an empty name. */
  namespace: string[];
  servers: { url: string; description?: string }[];
  authSchemes: AuthSchemeModel[];
  groups: GroupModel[];
  /** The service namespace. */
  source: Type;
}

export interface ApiModel {
  services: ServiceModel[];
  /** Every declared type reachable from an operation, in the order first used. */
  types: Map<TypeId, TypeDeclaration>;
}
