import {
  listServices,
  NoTarget,
  resolvePath,
  type EmitContext,
  type Program,
} from "@typespec/compiler";
import { reportDiagnostic, type AspNetEmitterOptions } from "./lib.js";
import { isNamespaceName } from "./names.js";
import { isInside } from "./paths.js";

/** Options with every default applied. */
export interface ResolvedOptions {
  style: "minimal" | "controllers";
  /** Undefined when not set and the spec does not have exactly one named service. */
  projectName: string | undefined;
  rootNamespace: string | undefined;
  hostOutputDir: string;
  scaffoldHost: boolean;
  scaffoldTests: boolean;
  mocks: boolean;
  openapi: boolean;
  collectionType: "array" | "enumerable";
  skipFormat: boolean;
}

/** The service namespace, such as "Acme.Widgets", when the spec has exactly one. */
function serviceName(program: Program): string | undefined {
  const services = listServices(program);
  if (services.length !== 1) {
    return undefined;
  }

  const names: string[] = [];
  for (let ns = services[0].type; ns?.name; ns = ns.namespace!) {
    names.unshift(ns.name);
  }
  return names.join(".") || undefined;
}

/**
 * Applies defaults and reports invalid combinations. Returns undefined when the options cannot be
 * used, so errors from other emitters or linters do not affect this one.
 */
export function resolveOptions(
  context: EmitContext<AspNetEmitterOptions>,
): ResolvedOptions | undefined {
  const { program, options } = context;
  let valid = true;

  for (const option of ["project-name", "root-namespace"] as const) {
    const value = options[option];
    if (value !== undefined && !isNamespaceName(value)) {
      valid = false;
      reportDiagnostic(program, {
        code: "invalid-name",
        format: { option, value },
        target: NoTarget,
      });
    }
  }

  const scaffoldHost = options["scaffold-host"] ?? true;
  let projectName = options["project-name"];
  if (projectName === undefined) {
    projectName = serviceName(program);
    if (projectName !== undefined && !isNamespaceName(projectName)) {
      valid = false;
      reportDiagnostic(program, {
        code: "invalid-service-name",
        format: { value: projectName },
        target: NoTarget,
      });
    }
  }
  const resolved: ResolvedOptions = {
    style: options.style ?? "minimal",
    projectName,
    rootNamespace: options["root-namespace"] ?? projectName,
    hostOutputDir: options["host-output-dir"] ?? resolvePath(program.projectRoot, "server"),
    scaffoldHost,
    scaffoldTests: options["scaffold-tests"] ?? false,
    mocks: options.mocks ?? false,
    openapi: options.openapi ?? true,
    collectionType: options["collection-type"] ?? "array",
    skipFormat: options["skip-format"] ?? false,
  };

  if (scaffoldHost) {
    const generated = resolvePath(program.projectRoot, context.emitterOutputDir);
    if (isInside(generated, resolvePath(program.projectRoot, resolved.hostOutputDir))) {
      valid = false;
      reportDiagnostic(program, { code: "host-inside-generated", target: NoTarget });
    }
  } else {
    // Only options the user turned on are worth a warning.
    const unused = [
      options["host-output-dir"] !== undefined && "host-output-dir",
      resolved.scaffoldTests && "scaffold-tests",
      resolved.mocks && "mocks",
    ];
    for (const option of unused) {
      if (option) {
        reportDiagnostic(program, { code: "requires-host", format: { option }, target: NoTarget });
      }
    }
  }

  return valid ? resolved : undefined;
}
