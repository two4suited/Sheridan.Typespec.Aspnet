import { resolvePath } from "@typespec/compiler";
import { pascalCase } from "../naming/identifiers.js";

/** The names of the projects and of the generated setup, which all follow the project name. */
export interface ProjectNames {
  /** The solution, and the start of every project name. */
  solution: string;
  generated: string;
  host: string;
  tests: string;
  /** The part of `Add<Name>Api` that names this API. */
  api: string;
}

export function projectNames(projectName: string): ProjectNames {
  return {
    solution: projectName,
    generated: `${projectName}.Generated`,
    host: `${projectName}.Api`,
    tests: `${projectName}.Api.Tests`,
    api: pascalCase(projectName),
  };
}

/**
 * The namespaces the scaffolded projects declare or, for `Tests`, are likely to. `folders` holds
 * the namespace parts below the root of each service group, whose stubs are declared below
 * `Services` in the same way.
 */
export function hostNamespaces({ host, tests }: ProjectNames, folders: string[][]): string[] {
  const services = `${host}.Services`;
  return [
    ...[[], ...folders].map((parts) => [services, ...parts].join(".")),
    `${host}.Authentication`,
    tests,
  ];
}

/** The folder the generated files are written to, without a trailing separator. */
export function generatedDir(output: string, names: ProjectNames, ownFolder: boolean): string {
  return ownFolder
    ? resolvePath(output, names.generated)
    : resolvePath(output).replace(/(?<=[^/:])\/$/, "");
}
