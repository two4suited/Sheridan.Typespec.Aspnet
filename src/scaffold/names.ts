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
