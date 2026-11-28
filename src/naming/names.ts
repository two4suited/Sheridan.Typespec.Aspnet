import { NoTarget, type Program } from "@typespec/compiler";
import { reportDiagnostic } from "../lib.js";
import type { ApiModel, TypeDeclaration, TypeId, TypeRef } from "../model/types.js";
import { pascalCase } from "./identifiers.js";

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
}

/**
 * Chooses C# names. The result depends only on the model, so it is the same on every run. A name
 * is numbered only when nothing better is free, and that is always reported.
 */
export function assignNames(program: Program, model: ApiModel, rootNamespace: string): Names {
  const declarations = [...model.types.values()].filter((type) => type.kind !== "scalar");
  const types = new Map<TypeId, TypeName>();
  // Compared without case, because file names on macOS and Windows ignore it.
  const taken = new Set<string>();

  // Types written by name choose first, so a derived or inline type never takes their name.
  const rank = (type: TypeDeclaration) =>
    type.name === undefined ? 2 : type.kind === "model" && type.omitted ? 1 : 0;
  for (const type of [...declarations].sort((a, b) => rank(a) - rank(b))) {
    const relative = relativeNamespace(model, type.namespace);
    const namespace = [rootNamespace, ...relative].join(".");
    const key = (name: string) => `${namespace}.${name}`.toLowerCase();
    const candidates = typeCandidates(model, type);
    let name = candidates.find((candidate) => !taken.has(key(candidate)));
    if (!name) {
      let number = 2;
      while (taken.has(key(`${candidates[0]}${number}`))) number++;
      name = `${candidates[0]}${number}`;
      reportDiagnostic(program, {
        code: "name-collision",
        format: { name: candidates[0], used: name },
        target: type.source ?? NoTarget,
      });
    }
    taken.add(key(name));
    types.set(type.id, { namespace, name, file: [...relative, `${name}.cs`].join("/") });
  }

  const members = new Map<TypeId, Map<string, string>>();
  for (const type of declarations) {
    if (type.kind !== "model") continue;
    const typeName = types.get(type.id)!.name;
    const used = new Set<string>();
    const names = new Map<string, string>();
    for (const property of type.properties) {
      const base = pascalCase(property.name);
      // A member cannot have the name of its type.
      let name = base === typeName ? `${base}Property` : base;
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
    members.set(type.id, names);
  }

  // Report in table order whatever order the names were chosen in.
  return { types: new Map(declarations.map((t) => [t.id, types.get(t.id)!])), members };
}

/** Namespace parts below the root. With one service, its own namespace is the root. */
function relativeNamespace(model: ApiModel, namespace: string[]): string[] {
  if (model.services.length === 1) {
    const service = model.services[0].namespace;
    if (service.every((part, index) => namespace[index] === part)) {
      return namespace.slice(service.length).map((part) => pascalCase(part));
    }
  }
  return namespace.map((part) => pascalCase(part));
}

/** Names to try for a type, best first. */
function typeCandidates(model: ApiModel, type: TypeDeclaration): string[] {
  const fromUse = pascalCase(...type.usage);
  if (type.name === undefined) return [fromUse];

  // `Page<Widget>` is named PageWidget. A friendly name already says what it should be.
  const name = type.friendlyName
    ? pascalCase(type.name)
    : pascalCase(type.name, ...type.templateArguments.map((a) => argumentName(model, a)));
  // A body shape shares its model's name unless the full model is generated too.
  return type.kind === "model" && type.omitted ? [name, `${name}Body`, fromUse] : [name];
}

function argumentName(
  model: ApiModel,
  argument: TypeRef | { kind: "value"; value: unknown },
): string {
  switch (argument.kind) {
    case "scalar":
      return pascalCase(argument.name);
    case "named": {
      const type = model.types.get(argument.id)!;
      return type.name === undefined ? pascalCase(...type.usage) : typeCandidates(model, type)[0];
    }
    case "array":
      return `${argumentName(model, argument.element)}Array`;
    case "record":
      return `${argumentName(model, argument.value)}Record`;
    case "nullable":
      return `Nullable${argumentName(model, argument.type)}`;
    case "tuple":
      return argument.elements.map((element) => argumentName(model, element)).join("");
    case "enumMember":
      return pascalCase(argument.member);
    case "literal":
    case "value":
      return pascalCase(JSON.stringify(argument.value));
    default:
      return pascalCase(argument.kind);
  }
}
