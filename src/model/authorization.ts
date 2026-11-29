// Who may call an operation, from `@useAuth` and the requirements around it (ADR 0093).
import type { Namespace, Operation, Program, Type } from "@typespec/compiler";
import {
  getAllHttpServices,
  getAuthentication,
  getAuthenticationForOperation,
  isOverloadSameEndpoint,
  type Authentication,
} from "@typespec/http";
import { declaredRequirements, type Requirable } from "../decorators.js";
import { reportDiagnostic, StateKeys } from "../lib.js";
import type { RequirementModel } from "./types.js";

export interface Authorization {
  /** True when a caller need not sign in. */
  anonymous: boolean;
  /** Every one must be met. Empty for an anonymous operation. */
  requirements: RequirementModel[];
}

/** A step from an operation outwards, with the declarations that stand there. */
interface Level {
  /** The one whose `@useAuth` TypeSpec reads at this step. */
  authentication: Authentication | undefined;
  /** An interface stands with every interface it extends. */
  declarations: Requirable[];
}

const allowsAnonymous = (authentication: Authentication) =>
  authentication.options.some(
    (option) => option.schemes.length === 1 && option.schemes[0].type === "noAuth",
  );

function levels(program: Program, operation: Operation): Level[] {
  const level = (own: Requirable, others: Requirable[] = []): Level => ({
    authentication: getAuthentication(program, own),
    declarations: [own, ...others],
  });
  const found = [level(operation)];
  if (operation.interface) {
    const extended = new Set<Requirable>();
    const queue = [...operation.interface.sourceInterfaces];
    for (const source of queue) {
      if (extended.has(source)) continue;
      extended.add(source);
      queue.push(...source.sourceInterfaces);
    }
    found.push(level(operation.interface, [...extended]));
  }
  // As far as the global namespace, which is where TypeSpec looks for authentication too.
  for (let namespace = operation.namespace; namespace; namespace = namespace.namespace) {
    found.push(level(namespace));
  }
  return found;
}

/**
 * The namespaces around the interface of an operation that are not around the operation itself,
 * as when it comes from an interface declared elsewhere. Their requirements apply too, though
 * TypeSpec does not read their `@useAuth` for it.
 */
function otherNamespaces(operation: Operation, found: Level[]): Namespace[] {
  const around = new Set(found.flatMap((level) => level.declarations));
  const others: Namespace[] = [];
  for (let next = operation.interface?.namespace; next; next = next.namespace) {
    if (!around.has(next)) others.push(next);
  }
  return others;
}

/** Everything around an operation that is copied with `is`. */
function aroundSource(program: Program, source: Operation): Requirable[] {
  const found = levels(program, source);
  const around = found.flatMap((level) => level.declarations);
  around.push(...otherNamespaces(source, found));
  // An instance of a template operation does not know its interface, though its declaration does.
  const parent = source.node && "parent" in source.node ? source.node.parent : undefined;
  if (!source.interface && parent) {
    const held = program.checker.getTypeForNode(parent);
    if (held.kind === "Interface") around.push(held, ...held.sourceInterfaces);
  }
  return around;
}

/**
 * What an operation comes from that is not around it: the interfaces its own extends, the
 * namespaces around that interface, and what it copies with `is`, with all that stands around it.
 * TypeSpec reads no `@useAuth` of these.
 */
function origins(program: Program, operation: Operation, found: Level[]): Requirable[] {
  const around = new Set(found.map((level) => level.declarations[0]));
  const from = found.flatMap((level) => level.declarations.slice(1));
  from.push(...otherNamespaces(operation, found));
  for (let source = operation.sourceOperation; source; source = source.sourceOperation) {
    from.push(...aroundSource(program, source));
  }
  return [...new Set(from)].filter((declaration) => !around.has(declaration));
}

/** The order of the values says nothing. */
const requirementKey = (requirement: RequirementModel) =>
  JSON.stringify({ ...requirement, values: [...requirement.values].sort() });

/**
 * True when an operation copied with `is` leaves behind a requirement written around what it
 * copies: only the source's own come with it (ADR 0093).
 */
function leavesBehind(
  program: Program,
  operation: Operation,
  applied: RequirementModel[],
): boolean {
  const kept = new Set(applied.map(requirementKey));
  for (let source = operation.sourceOperation; source; source = source.sourceOperation) {
    const dropped = aroundSource(program, source)
      .flatMap((declaration) => declaredRequirements(program, declaration))
      .some((requirement) => !kept.has(requirementKey(requirement)));
    if (dropped) return true;
  }
  return false;
}

/**
 * Reports every fault of who may call the operations of a spec. An overload on the route of its
 * base is one endpoint with it, so it must say the same.
 */
export function checkAuthorization(program: Program) {
  const [services] = getAllHttpServices(program);
  const resolve = authorizationResolver(program);
  for (const operation of services.flatMap((service) => service.operations)) {
    const authorization = resolve(operation.operation);
    const { overloading } = operation;
    if (!overloading || !isOverloadSameEndpoint({ ...operation, overloading })) continue;
    const said = (found: Operation, resolved: Authorization) =>
      JSON.stringify([
        resolved,
        getAuthenticationForOperation(program, found)?.options.map((option) =>
          option.schemes.map((scheme) => scheme.id),
        ),
      ]);
    const base = overloading.operation;
    if (said(operation.operation, authorization) !== said(base, resolve(base))) {
      reportDiagnostic(program, { code: "overload-authorization", target: operation.operation });
    }
  }
}

/**
 * Resolves operations one at a time, reporting each fault of a declaration once, however many
 * operations it reaches.
 */
export function authorizationResolver(program: Program) {
  // Kept by the program, as the validator and the emitter each check it.
  const reported = program.stateMap(StateKeys.reported) as Map<Type, Set<string>>;

  function report(
    code:
      | "empty-authentication"
      | "combined-no-auth"
      | "requirement-on-anonymous"
      | "unapplied-authentication"
      | "unapplied-requirement",
    target: Type,
  ) {
    const codes = reported.get(target) ?? new Set<string>();
    reported.set(target, codes);
    if (codes.has(code)) return;
    codes.add(code);
    reportDiagnostic(program, { code, target });
  }

  return (operation: Operation): Authorization => {
    const found = levels(program, operation);
    const others = otherNamespaces(operation, found);
    const required = (declaration: Requirable) =>
      declaredRequirements(program, declaration).length > 0;
    for (const { authentication, declarations } of found) {
      // A declaration cannot both allow anonymous calls and require something of the caller.
      if (
        authentication &&
        allowsAnonymous(authentication) &&
        declaredRequirements(program, declarations[0]).length > 0
      ) {
        report("requirement-on-anonymous", declarations[0]);
      }
    }

    const declaring = found.findIndex((level) => level.authentication !== undefined);
    const authentication = found[declaring]?.authentication;
    for (const option of authentication?.options ?? []) {
      const target = found[declaring].declarations[0];
      if (option.schemes.length === 0) report("empty-authentication", target);
      if (option.schemes.length > 1 && option.schemes.some((s) => s.type === "noAuth")) {
        report("combined-no-auth", target);
      }
    }

    if (authentication && allowsAnonymous(authentication)) {
      // A requirement written at or below the `NoAuth` would be ignored, so it is refused.
      // So is one around an interface declared elsewhere, which the `NoAuth` is not below.
      const ignored = found.slice(0, declaring + 1).flatMap((level) => level.declarations);
      for (const declaration of [...ignored, ...others]) {
        if (required(declaration)) report("requirement-on-anonymous", declaration);
      }
      // Said where the operation opens only because of a namespace, though what it comes from
      // asks for a sign-in. A `NoAuth` on the operation or its interface says it is meant.
      const own = operation.interface ? 2 : 1;
      const asks = (declaration: Requirable) => {
        const declared = getAuthentication(program, declaration);
        return declared !== undefined && !allowsAnonymous(declared);
      };
      if (declaring >= own && origins(program, operation, found).some(asks)) {
        report("unapplied-authentication", operation);
      }
      if (declaring >= own && leavesBehind(program, operation, [])) {
        report("unapplied-requirement", operation);
      }
      return { anonymous: true, requirements: [] };
    }

    // The outermost first, and each requirement once.
    const requirements = new Map<string, RequirementModel>();
    const inwards = [...found.flatMap((level) => level.declarations), ...others];
    for (const declaration of inwards.reverse()) {
      for (const requirement of declaredRequirements(program, declaration)) {
        requirements.set(requirementKey(requirement), requirement);
      }
    }
    const applied = [...requirements.values()];
    if (leavesBehind(program, operation, applied)) report("unapplied-requirement", operation);
    return { anonymous: false, requirements: applied };
  };
}
