// Files of the developer are never rewritten, so a compile says when they no longer fit.
import { NoTarget, resolvePath, type Program } from "@typespec/compiler";
import { reportDiagnostic } from "../lib.js";
import type { ProjectNames } from "./names.js";
import { projectReference } from "./projects.js";

async function read(program: Program, path: string): Promise<string | undefined> {
  try {
    return (await program.host.readFile(path)).text;
  } catch {
    return undefined;
  }
}

const slashes = (text: string) => text.replaceAll("\\", "/");

/**
 * Reports a host project that no longer refers to the generated project, and a solution that lacks
 * the test project. `reference` is the path of the generated project from the host folder.
 */
export async function checkReferences(
  program: Program,
  host: string,
  names: ProjectNames,
  reference: string,
  tests: boolean,
): Promise<void> {
  const project = resolvePath(host, names.host, `${names.host}.csproj`);
  const content = await read(program, project);
  const expected = projectReference(reference);
  if (content !== undefined && !slashes(content).includes(expected)) {
    reportDiagnostic(program, {
      code: "host-reference-stale",
      format: { path: project, expected },
      target: NoTarget,
    });
  }
  const solution = resolvePath(host, `${names.solution}.slnx`);
  const listing = tests ? await read(program, solution) : undefined;
  const test = `${names.tests}/${names.tests}.csproj`;
  if (listing !== undefined && !slashes(listing).includes(test)) {
    reportDiagnostic(program, {
      code: "solution-missing-project",
      format: { path: solution, expected: test },
      target: NoTarget,
    });
  }
}
