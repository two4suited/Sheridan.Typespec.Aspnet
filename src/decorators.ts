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
  const blank = (value: string) => value.trim() === "";
  const empty =
    (requirement.claim !== undefined && blank(requirement.claim)) || requirement.values.some(blank);
  // A token lists its scopes separated by spaces, so one holding a space could never be met.
  if (!empty && requirement.kind === "scope" && requirement.values.some((v) => /\s/.test(v))) {
    reportDiagnostic(context.program, {
      code: "empty-requirement",
      messageId: "scope",
      target: context.decoratorTarget,
    });
    return;
  }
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
    maxRequestBodySize(context: DecoratorContext, target: Operation, bytes: number) {
      if (bytes < 0) {
        reportDiagnostic(context.program, {
          code: "negative-body-size",
          target: context.decoratorTarget,
        });
        return;
      }
      context.program.stateMap(StateKeys.maxRequestBodySize).set(target, bytes);
    },
    requiresScope(context: DecoratorContext, target: Requirable, ...values: string[]) {
      declare(context, target, "requiresScope", { kind: "scope", values });
    },
  },
};
