import { NoTarget, type Program, type Type } from "@typespec/compiler";
import { reportDiagnostic } from "../lib.js";
import { holdsStreams } from "../render/shared/streams.js";
import type {
  ApiModel,
  ModelDeclaration,
  UnionDeclaration,
  TypeDeclaration,
  TypeId,
  TypeRef,
  VersionRef,
} from "../model/types.js";
import { pascalCase } from "./identifiers.js";
import { nameServices, type ServiceName } from "./services.js";

// Types that generated code and handler signatures refer to by their short names.
const frameworkTypes = (
  "Action Array Attribute Boolean Byte CancellationToken Char Console Convert DateOnly " +
  "DateTime DateTimeOffset Decimal Dictionary Double Enum Environment Exception Func Guid " +
  "Assert Fact IAsyncEnumerable IEnumerable IReadOnlyList Int16 Int32 Int64 IRequestContext IResourceAuthorizer JsonSetup List " +
  "Math Microsoft Nullable " +
  "Program ServiceCollection WebApplication " +
  "Object Single String System Task TimeOnly TimeSpan Type Uri Value ValueTask"
).split(" ");

// Namespaces below the root that hold the emitter's own code.
const ownNamespaces = [
  "Authentication",
  "Authorization",
  "Serialization",
  "Validation",
  "Requests",
  "Responses",
  "Routing",
  "Documentation",
  "Streams",
];

// Names a record already has, which a property cannot take.
const recordMembers = new Set(
  "Clone Deconstruct EqualityContract Equals GetHashCode GetType PrintMembers ToString".split(" "),
);

// File names that Windows does not allow.
const deviceNames = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

// Folders that are not compiled: the .NET SDK leaves out `obj` and builds into `bin`, at the root
// of a project and without regard to case.
const buildFolders = /^(obj|bin)$/i;

/** The folders of a file: those of its namespace, or a name the platform and the SDK allow. */
function foldersOf(relative: string[]): string[] {
  return relative.map((part, index) =>
    deviceNames.test(part) || (index === 0 && buildFolders.test(part)) ? `${part}_` : part,
  );
}

/** The part of the namespace that a folder stands for. */
export function namespacePart(folder: string): string {
  const part = folder.replace(/_$/, "");
  return deviceNames.test(part) || buildFolders.test(part) ? part : folder;
}

// Leaves room under the usual limit of 255 bytes for a file name.
const maxNameBytes = 200;

/** A stable short hash, to keep shortened names apart. */
function hash(text: string): string {
  let value = 2166136261;
  for (const character of text) {
    value = Math.imul(value ^ character.codePointAt(0)!, 16777619) >>> 0;
  }
  return value.toString(36);
}

function shorten(name: string): string {
  if (Buffer.byteLength(name) <= maxNameBytes) return name;
  let start = [...name];
  while (Buffer.byteLength(start.join("")) > maxNameBytes - 10) start = start.slice(0, -1);
  return `${start.join("")}_${hash(name)}`;
}

export interface TypeName {
  namespace: string;
  name: string;
  /** Path of the file declaring the type, relative to the generated project. */
  file: string;
}

export interface Names {
  /** Names of every model, enum and union. Scalars map to existing C# types and have none. */
  types: ReadonlyMap<TypeId, TypeName>;
  /** C# property names of a model's own properties, keyed by TypeSpec property name. */
  members: ReadonlyMap<TypeId, ReadonlyMap<string, string>>;
  /** The service interfaces, one for each group of operations. */
  services: ServiceName[];
}

/**
 * Chooses C# names. The result depends only on the model, so it is the same on every run. A name
 * is numbered only when nothing better is free, and that is always reported. `hostNamespaces` gives
 * those of the scaffolded projects, if there are any, from the relative namespace of each service
 * group.
 */
export function assignNames(
  program: Program,
  model: ApiModel,
  rootNamespace: string,
  setupNames: string[] = [],
  style: "minimal" | "controllers" = "minimal",
  serviceStyle: "service" | "handlers" = "service",
  hostNamespaces: (folders: string[][]) => string[] = () => [],
): Names {
  const declarations = [...model.types.values()].filter((type) => type.kind !== "scalar");
  const types = new Map<TypeId, TypeName>();
  // Compared without case, because file names on macOS and Windows ignore it. A type cannot
  // share its full name with a namespace, so namespaces are taken first.
  const taken = new Set<string>();
  const namespaces = new Set<string>();
  for (const type of declarations) {
    const parts = [rootNamespace, ...namespaceOf(model, rootNamespace, type, setupNames)];
    for (let length = 1; length <= parts.length; length++) {
      namespaces.add(parts.slice(0, length).join(".").toLowerCase());
    }
  }
  const groupFolders = model.services
    .flatMap((service) => service.groups)
    .map((group) => namespaceOf(model, rootNamespace, group, setupNames));
  for (const folders of groupFolders) {
    const parts = [rootNamespace, ...folders];
    for (let length = 1; length <= parts.length; length++) {
      namespaces.add(parts.slice(0, length).join(".").toLowerCase());
    }
  }
  // The scaffolded projects refer to the generated types, so a type with the full name of one of
  // their namespaces could not be named there. No file is named after these, so case counts.
  const hostTaken = new Set<string>();
  for (const namespace of hostNamespaces(groupFolders)) {
    const parts = namespace.split(".");
    for (let length = 1; length <= parts.length; length++) {
      hostTaken.add(parts.slice(0, length).join("."));
    }
  }
  // The emitter's own namespaces. `Streams` is one only where something is streamed, so that a
  // type of that name keeps it elsewhere.
  for (const own of ownNamespaces) {
    if (own !== "Streams" || holdsStreams(model)) {
      namespaces.add(`${rootNamespace}.${own}`.toLowerCase());
    }
  }
  // A type named like part of the root namespace, or like a common .NET type, would hide it.
  const reserved = new Set(
    [...rootNamespace.split("."), ...frameworkTypes, ...setupNames].map((name) =>
      name.toLowerCase(),
    ),
  );

  // Types written by name choose first, so a derived or inline type never takes their name.
  const rank = (type: TypeDeclaration) => (type.name === undefined ? 2 : isShape(type) ? 1 : 0);
  for (const type of [...declarations].sort((a, b) => rank(a) - rank(b))) {
    const relative = namespaceOf(model, rootNamespace, type, setupNames);
    const namespace = [rootNamespace, ...relative].join(".");
    const key = (name: string) => `${namespace}.${name}`.toLowerCase();
    const candidates = typeCandidates(model, type).map(shorten);
    const hides = (candidate: string) =>
      reserved.has(candidate.toLowerCase()) ||
      namespaces.has(key(candidate)) ||
      hostTaken.has(`${namespace}.${candidate}`);
    const free = (candidate: string) => !taken.has(key(candidate)) && !hides(candidate);
    if (candidates[0] !== typeCandidates(model, type)[0]) {
      reportDiagnostic(program, {
        code: "name-too-long",
        format: { used: candidates[0] },
        target: type.source ?? NoTarget,
      });
    }
    // A hidden .NET or namespace name gets a suffix, which is reported like any other clash.
    if (hides(candidates[0])) {
      candidates.push(`${candidates[0]}Model`);
      const used = candidates.find(free);
      if (used) {
        reportDiagnostic(program, {
          code: "name-collision",
          format: { name: candidates[0], used },
          target: type.source ?? NoTarget,
        });
      }
    }
    let name = candidates.find(free);
    if (!name) {
      let number = 2;
      while (!free(`${candidates[0]}${number}`)) number++;
      name = `${candidates[0]}${number}`;
      reportDiagnostic(program, {
        code: "name-collision",
        format: { name: candidates[0], used: name },
        target: type.source ?? NoTarget,
      });
    }
    taken.add(key(name));
    const file = deviceNames.test(name) ? `${name}_.cs` : `${name}.cs`;
    types.set(type.id, { namespace, name, file: [...foldersOf(relative), file].join("/") });
  }

  const members = new Map<TypeId, Map<string, string>>();
  /** Names a model's properties after those of its base, which it inherits. */
  const nameMembers = (type: ModelDeclaration): Map<string, string> => {
    const done = members.get(type.id);
    if (done) return done;
    const base = type.base ? (model.types.get(type.base) as ModelDeclaration) : undefined;
    const inherited = base ? new Map(nameMembers(base)) : new Map<string, string>();
    for (let current = base; current?.base;) {
      current = model.types.get(current.base) as ModelDeclaration;
      for (const [key, value] of nameMembers(current)) inherited.set(key, value);
    }
    const typeName = types.get(type.id)!.name;
    const used = new Set(inherited.values());
    // The dictionary of additional properties, here or in a base, keeps its own name.
    for (let current: ModelDeclaration | undefined = type; current;) {
      if (current.additionalProperties) {
        const owner = types.get(current.id)!.name;
        used.add(
          owner === "AdditionalProperties" ? "AdditionalPropertiesValues" : "AdditionalProperties",
        );
      }
      current = current.base ? (model.types.get(current.base) as ModelDeclaration) : undefined;
    }
    const names = new Map<string, string>();
    members.set(type.id, names);
    for (const property of type.properties) {
      // A property redeclared from a base keeps the base's name.
      const existing = inherited.get(property.name);
      if (existing) {
        names.set(property.name, existing);
        continue;
      }
      const wanted = pascalCase(property.name);
      // A member cannot have the name of its type, or of something every record has.
      let name = wanted === typeName || recordMembers.has(wanted) ? `${wanted}Property` : wanted;
      if (used.has(name)) {
        let number = 2;
        while (used.has(`${name}${number}`)) number++;
        reportDiagnostic(program, {
          code: "name-collision",
          format: { name, used: `${name}${number}` },
          target: property.source,
        });
        name = `${name}${number}`;
      }
      used.add(name);
      names.set(property.name, name);
    }
    return names;
  };
  for (const type of declarations) {
    if (type.kind === "model") nameMembers(type);
  }

  /** Takes a name for an interface or a result, which spec types have had first. */
  const claim = (relative: string[], wanted: string, target: Type) => {
    const namespace = [rootNamespace, ...relative].join(".");
    const free = (name: string) => {
      const key = `${namespace}.${name}`.toLowerCase();
      return (
        !taken.has(key) &&
        !namespaces.has(key) &&
        !hostTaken.has(`${namespace}.${name}`) &&
        !reserved.has(name.toLowerCase())
      );
    };
    const short = shorten(wanted);
    if (short !== wanted) {
      reportDiagnostic(program, { code: "name-too-long", format: { used: short }, target });
    }
    let name = short;
    for (let number = 2; !free(name); number++) name = `${short}${number}`;
    if (name !== short) {
      reportDiagnostic(program, {
        code: "name-collision",
        format: { name: wanted, used: name },
        target,
      });
    }
    taken.add(`${namespace}.${name}`.toLowerCase());
    return { name, file: [...foldersOf(relative), `${name}.cs`].join("/") };
  };
  /** A short name for a response body, to tell apart the cases of one status. */
  const describe = (ref: TypeRef): string =>
    ref.kind === "named"
      ? (types.get(ref.id)?.name ?? argumentName(model, ref))
      : argumentName(model, ref);
  const services = nameServices(
    program,
    model,
    rootNamespace,
    (group) => namespaceOf(model, rootNamespace, group, setupNames),
    claim,
    describe,
    style,
    serviceStyle,
  );

  // Report in table order whatever order the names were chosen in.
  return { types: new Map(declarations.map((t) => [t.id, types.get(t.id)!])), members, services };
}

/** Where a type or interface comes from. */
interface Placed {
  namespace: string[];
  version?: VersionRef;
}

/** The namespace parts below the root of a type or interface of the spec. */
function namespaceOf(
  model: ApiModel,
  rootNamespace: string,
  placed: Placed,
  setupNames: string[],
): string[] {
  // A namespace from the spec must not merge with one of the emitter's own, nor take the name of
  // a class the emitter writes in the root.
  const own = [...ownNamespaces, ...setupNames];
  return versionedNamespace(model, rootNamespace, placed).map((part, index) =>
    index === 0 && own.includes(part) ? `${part}Types` : part,
  );
}

/**
 * The relative namespace, with that of its version for a versioned service (ADR 0020). The version
 * follows the namespace of the service, and what is declared outside it goes below the version too.
 */
function versionedNamespace(
  model: ApiModel,
  rootNamespace: string,
  { namespace, version }: Placed,
): string[] {
  const relative = relativeNamespace(model, rootNamespace, namespace);
  if (!version) return relative;
  const service = relativeNamespace(model, rootNamespace, version.service);
  const inside = version.service.every((part, index) => namespace[index] === part);
  const below = inside ? relative.slice(service.length) : relative;
  return [...service, version.part, ...below];
}

/**
 * Namespace parts below the root. With one service, its own namespace is the root. Elsewhere, parts
 * shared with the root are dropped, and a part named like one of the root's is renamed, so that no
 * namespace hides the root.
 */
function relativeNamespace(model: ApiModel, rootNamespace: string, namespace: string[]): string[] {
  // The versions of a service share its namespace.
  const declared = new Set(model.services.map((found) => found.namespace.join(".")));
  const service = declared.size === 1 ? model.services[0].namespace : undefined;
  if (service?.every((part, index) => namespace[index] === part)) {
    namespace = namespace.slice(service.length);
  } else {
    const shared = service ?? rootNamespace.split(".");
    let start = 0;
    while (start < namespace.length && namespace[start] === shared[start]) start++;
    namespace = namespace.slice(start);
  }
  const root = new Set(rootNamespace.toLowerCase().split("."));
  return namespace
    .map((part) => pascalCase(part))
    .map((part) => (root.has(part.toLowerCase()) ? `${part}Types` : part));
}

/** True for a copy of a model or union made for a request or response body. */
function isShape(type: TypeDeclaration): type is ModelDeclaration | UnionDeclaration {
  return (type.kind === "model" || type.kind === "union") && type.omitted !== undefined;
}

/**
 * What a type has in common with its request and response shapes, which stands for it while names
 * are made.
 */
const identity = (type: TypeDeclaration): Type | TypeId => type.source ?? type.id;

/**
 * Names to try for a type, best first. `naming` holds the types whose names are being made, as an
 * argument of a template can hold the instance it is an argument of.
 */
function typeCandidates(
  model: ApiModel,
  type: TypeDeclaration,
  naming: ReadonlySet<Type | TypeId> = new Set(),
): string[] {
  const fromUse = pascalCase(...type.usage);
  if (type.name === undefined) return [fromUse];

  // `Page<Widget>` is named PageWidget. A friendly name already says what it should be.
  const name = type.friendlyName
    ? pascalCase(type.name)
    : pascalCase(
        type.name,
        ...type.templateArguments.map((a) =>
          argumentName(model, a, new Set([...naming, identity(type)])),
        ),
      );
  // A body shape shares its model's name unless the full model is generated too.
  if (!isShape(type)) return [name];
  // A request shape says which request it is for.
  return type.phase
    ? [`${name}${type.phase}`, `${name}${type.phase}Request`, fromUse]
    : [name, `${name}Body`, fromUse];
}

function argumentName(
  model: ApiModel,
  argument: TypeRef | { kind: "value"; value: unknown },
  naming: ReadonlySet<Type | TypeId> = new Set(),
): string {
  switch (argument.kind) {
    case "scalar":
      return pascalCase(argument.name);
    case "named": {
      const type = model.types.get(argument.id)!;
      if (type.name === undefined) return pascalCase(...type.usage);
      // A type that is already being named stands for itself, without its arguments.
      return naming.has(identity(type))
        ? pascalCase(type.name)
        : typeCandidates(model, type, naming)[0];
    }
    case "array":
      return `${argumentName(model, argument.element, naming)}Array`;
    case "record":
      return `${argumentName(model, argument.value, naming)}Record`;
    case "nullable":
      return `Nullable${argumentName(model, argument.type, naming)}`;
    case "tuple":
      return argument.elements.map((element) => argumentName(model, element, naming)).join("");
    case "enumMember":
      return pascalCase(argument.member);
    case "literal":
    case "value":
      return pascalCase(JSON.stringify(argument.value));
    default:
      return pascalCase(argument.kind);
  }
}
