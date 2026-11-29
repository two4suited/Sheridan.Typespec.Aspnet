// Who may call an operation, from `@useAuth` and the requirements around it (ADR 0093).
import type { Operation, Program, Type } from "@typespec/compiler";
import { getAuthentication, type Authentication } from "@typespec/http";
import { declaredRequirements, type Requirable } from "../decorators.js";
import { reportDiagnostic } from "../lib.js";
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
 * Resolves operations one at a time, reporting each fault of a declaration once, however many
 * operations it reaches.
 */
export function authorizationResolver(program: Program) {
  const reported = new Map<string, Set<Type>>();

  function report(
    code: "empty-authentication" | "combined-no-auth" | "requirement-on-anonymous",
    target: Type,
  ) {
    const targets = reported.get(code) ?? new Set<Type>();
    reported.set(code, targets);
    if (targets.has(target)) return;
    targets.add(target);
    reportDiagnostic(program, { code, target });
  }

  /** Says once that a declared requirement is not yet checked by the server. */
  const warned = new Set<Type>();
  function warn(target: Requirable) {
    if (warned.has(target)) return;
    warned.add(target);
    reportDiagnostic(program, { code: "authorization-not-enforced", target });
  }

  return (operation: Operation): Authorization => {
    const found = levels(program, operation);
    for (const { authentication, declarations } of found) {
      for (const declaration of declarations) {
        if (declaredRequirements(program, declaration).length > 0) warn(declaration);
      }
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
      for (const { declarations } of found.slice(0, declaring + 1)) {
        for (const declaration of declarations) {
          if (declaredRequirements(program, declaration).length > 0) {
            report("requirement-on-anonymous", declaration);
          }
        }
      }
      return { anonymous: true, requirements: [] };
    }

    // The outermost first, and each requirement once.
    const requirements = new Map<string, RequirementModel>();
    for (const { declarations } of [...found].reverse()) {
      for (const declaration of [...declarations].reverse()) {
        for (const requirement of declaredRequirements(program, declaration)) {
          requirements.set(JSON.stringify(requirement), requirement);
        }
      }
    }
    return { anonymous: false, requirements: [...requirements.values()] };
  };
}
