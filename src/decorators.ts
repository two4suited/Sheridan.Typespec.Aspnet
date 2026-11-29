// The authorization decorators of the `AspNet` namespace (ADR 0092), and what they declare.
import type {
  DecoratorContext,
  Interface,
  Namespace,
  Operation,
  Program,
} from "@typespec/compiler";
import { reportDiagnostic, StateKeys } from "./lib.js";
import type { RequirementModel } from "./model/types.js";

export type Requirable = Namespace | Interface | Operation;

/** The requirements declared on one namespace, interface or operation. */
export function declaredRequirements(program: Program, target: Requirable): RequirementModel[] {
  return program.stateMap(StateKeys.requirements).get(target) ?? [];
}

function declare(
  context: DecoratorContext,
  target: Requirable,
  decorator: string,
  requirement: RequirementModel,
  /** True when naming no value means any value. */
  anyValue = false,
) {
  const empty = requirement.claim === "" || requirement.values.includes("");
  if (empty || (!anyValue && requirement.values.length === 0)) {
    reportDiagnostic(context.program, {
      code: "empty-requirement",
      format: { decorator },
      target: context.decoratorTarget,
    });
    return;
  }
  const declared = declaredRequirements(context.program, target);
  context.program.stateMap(StateKeys.requirements).set(target, [...declared, requirement]);
}

export const $decorators = {
  AspNet: {
    requiresRole(context: DecoratorContext, target: Requirable, ...values: string[]) {
      declare(context, target, "requiresRole", { kind: "role", values });
    },
    requiresPolicy(context: DecoratorContext, target: Requirable, ...values: string[]) {
      declare(context, target, "requiresPolicy", { kind: "policy", values });
    },
    requiresClaim(
      context: DecoratorContext,
      target: Requirable,
      claim: string,
      ...values: string[]
    ) {
      declare(context, target, "requiresClaim", { kind: "claim", claim, values }, true);
    },
    requiresScope(context: DecoratorContext, target: Requirable, ...values: string[]) {
      declare(context, target, "requiresScope", { kind: "scope", values });
    },
  },
};
