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

export type TypeRef =
  /** A built-in scalar, such as "int32". */
  | { kind: "scalar"; name: string }
  /** A model, enum, union or custom scalar declared in the type table. */
  | { kind: "named"; id: TypeId }
  | { kind: "array"; element: TypeRef }
  | { kind: "record"; value: TypeRef }
  | { kind: "tuple"; elements: TypeRef[] }
  | { kind: "nullable"; type: TypeRef }
  | { kind: "literal"; value: string | number | boolean }
  | { kind: "null" }
  /** The spec says `unknown`. */
  | { kind: "unknown" };

export interface PropertyModel extends Documented {
  name: string;
  /** Name in JSON, after `@encodedName`. */
  wireName: string;
  type: TypeRef;
  optional: boolean;
  default?: unknown;
  /** Lifecycle phases the property is visible in, such as "Read" and "Create". */
  visibility: string[];
  source: Type;
}

interface DeclarationBase extends Documented {
  id: TypeId;
  /** Undefined for types written inline. */
  name: string | undefined;
  namespace: string[];
  /** Arguments of a template instance such as `Page<Widget>`. */
  templateArguments: TypeRef[];
  /** Where the type was first used, for naming inline types, such as ["Widgets", "read"]. */
  usage: string[];
  source: Type;
}

export interface ModelDeclaration extends DeclarationBase {
  kind: "model";
  base?: TypeId;
  /** Declared properties, without inherited ones. */
  properties: PropertyModel[];
  /** Value type of properties beyond the declared ones. */
  additionalProperties?: TypeRef;
  /** Property naming the concrete type among those derived from this one. */
  discriminator?: string;
  /** True for `@error` models. */
  isError: boolean;
}

export interface EnumDeclaration extends DeclarationBase {
  kind: "enum";
  members: (Documented & { name: string; value: string | number })[];
}

export interface UnionDeclaration extends DeclarationBase {
  kind: "union";
  variants: (Documented & { name: string | undefined; type: TypeRef })[];
}

export interface ScalarDeclaration extends DeclarationBase {
  kind: "scalar";
  /** The built-in scalar this derives from, when it derives from one. */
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
  /** For arrays and objects in the query or path: one item per name rather than a joined value. */
  explode: boolean;
  source: Type;
}

export interface PartModel {
  /** Undefined for unnamed parts of a tuple body. */
  name: string | undefined;
  body: BodyModel;
  optional: boolean;
  /** True when the part may repeat. */
  multi: boolean;
}

export type BodyModel =
  | { kind: "single"; type: TypeRef; contentTypes: string[] }
  | { kind: "file"; isText: boolean; contentTypes: string[] }
  | { kind: "multipart"; parts: PartModel[]; contentTypes: string[] };

export interface ResponseContentModel {
  headers: ParameterModel[];
  /** Undefined when the response has no body. */
  body: BodyModel | undefined;
}

export interface ResponseModel extends Documented {
  status: number | { start: number; end: number } | "default";
  /** True when the response type is an `@error` model. */
  isError: boolean;
  contents: ResponseContentModel[];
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
  flows?: { type: string; authorizationUrl?: string; tokenUrl?: string; refreshUrl?: string }[];
}

export interface OperationModel extends Documented {
  name: string;
  verb: "get" | "put" | "post" | "patch" | "delete" | "head";
  /** Route, such as "/widgets/{id}". */
  path: string;
  uriTemplate: string;
  parameters: ParameterModel[];
  body: (BodyModel & { optional: boolean }) | undefined;
  responses: ResponseModel[];
  /** Alternatives, any one of which is enough. Empty when the spec says nothing. */
  auth: AuthOptionModel[];
  source: Type;
}

/** The operations of one TypeSpec interface, or those declared directly in a namespace. */
export interface GroupModel extends Documented {
  name: string;
  namespace: string[];
  kind: "interface" | "namespace";
  operations: OperationModel[];
  source: Type;
}

export interface ServiceModel extends Documented {
  /** Empty for operations outside any named namespace. */
  namespace: string[];
  servers: { url: string; description?: string }[];
  authSchemes: AuthSchemeModel[];
  groups: GroupModel[];
}

export interface ApiModel {
  services: ServiceModel[];
  /** Every declared type reachable from an operation, in the order first used. */
  types: Map<TypeId, TypeDeclaration>;
}
