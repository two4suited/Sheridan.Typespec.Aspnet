import {
  listServices,
  NoTarget,
  resolvePath,
  type EmitContext,
  type Program,
} from "@typespec/compiler";
import { reportDiagnostic, type AspNetEmitterOptions } from "./lib.js";
import { isNamespaceName } from "./names.js";
import { generatedDir, projectNames } from "./scaffold/names.js";
import { isInside } from "./paths.js";

/** Options with every default applied. */
export interface ResolvedOptions {
  style: "minimal" | "controllers";
  projectName: string;
  rootNamespace: string;
  hostOutputDir: string;
  scaffoldHost: boolean;
  scaffoldTests: boolean;
  generatedFolder: boolean;
  generatedProject: boolean;
  mocks: boolean;
  openapi: boolean;
  collectionType: "array" | "enumerable";
  serviceStyle: "service" | "handlers";
  aot: boolean;
}

/** The service namespace, such as "Acme.Widgets", when the spec declares exactly one. */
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

  // Accepted until 2.0, so that settings which name it keep working. Either value is reported.
  if (options["skip-format"] !== undefined) {
    reportDiagnostic(program, {
      code: "deprecated-option",
      format: { option: "skip-format" },
      target: NoTarget,
    });
  }

  const scaffoldHost = options["scaffold-host"] ?? true;
  let projectName = options["project-name"];
  if (projectName === undefined) {
    if (listServices(program).length > 1) {
      // Several services share one solution, which no single service can name.
      valid = false;
      reportDiagnostic(program, { code: "project-name-required", target: NoTarget });
    } else {
      projectName = serviceName(program);
      if (projectName === undefined) {
        reportDiagnostic(program, { code: "default-project-name", target: NoTarget });
      } else if (!isNamespaceName(projectName)) {
        valid = false;
        reportDiagnostic(program, {
          code: "invalid-service-name",
          format: { value: projectName },
          target: NoTarget,
        });
      }
    }
  }
  projectName ??= "ServiceProject";
  const resolved: ResolvedOptions = {
    style: options.style ?? "minimal",
    projectName,
    rootNamespace: options["root-namespace"] ?? projectName,
    hostOutputDir: options["host-output-dir"] ?? resolvePath(program.projectRoot, "server"),
    scaffoldHost,
    scaffoldTests: options["scaffold-tests"] ?? false,
    generatedFolder: options["generated-folder"] ?? true,
    generatedProject: options["generated-project"] ?? true,
    mocks: options.mocks ?? false,
    openapi: options.openapi ?? true,
    collectionType: options["collection-type"] ?? "array",
    serviceStyle: options["service-style"] ?? "service",
    aot: options.aot ?? false,
  };

  if (resolved.aot && resolved.style === "controllers") {
    valid = false;
    reportDiagnostic(program, { code: "aot-needs-minimal-api", target: NoTarget });
  }

  if (scaffoldHost) {
    if (!resolved.generatedProject) {
      valid = false;
      reportDiagnostic(program, { code: "host-needs-project", target: NoTarget });
    }
    const generated = resolvePath(program.projectRoot, context.emitterOutputDir);
    const host = resolvePath(program.projectRoot, resolved.hostOutputDir);
    if (isInside(generated, host)) {
      valid = false;
      reportDiagnostic(program, { code: "host-inside-generated", target: NoTarget });
    }
    // A host or test project compiles every file under it, including generated ones.
    const names = projectNames(resolved.projectName);
    const own = generatedDir(generated, names, resolved.generatedFolder);
    if ([names.host, names.tests].some((name) => isInside(resolvePath(host, name), own))) {
      valid = false;
      reportDiagnostic(program, { code: "generated-inside-host", target: NoTarget });
    }
    // The host's entry point is a class of this name.
    if (resolved.rootNamespace.split(".")[0] === "Program") {
      valid = false;
      reportDiagnostic(program, { code: "reserved-namespace", target: NoTarget });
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
