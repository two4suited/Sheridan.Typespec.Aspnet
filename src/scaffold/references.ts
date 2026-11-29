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

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** A path as MSBuild reads it from a project file. */
const decode = (text: string) =>
  text
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => entities[name])
    .replace(/%([0-9A-Fa-f]{2})/g, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replaceAll("\\", "/");

/** The projects a project file refers to. Comments do not count. */
function references(content: string): string[] {
  const live = content.replace(/<!--[\s\S]*?-->/g, "");
  return [...live.matchAll(/<ProjectReference\b[^>]*?\bInclude\s*=\s*(["'])([\s\S]*?)\1/g)].flatMap(
    (match) => match[2].split(";").map((path) => decode(path.trim())),
  );
}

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
  if (content !== undefined) {
    const found = references(content);
    // A reference may also come from a file that MSBuild imports into the project.
    for (const folder of [resolvePath(host, names.host), host]) {
      for (const file of ["Directory.Build.props", "Directory.Build.targets"]) {
        const imported = await read(program, resolvePath(folder, file));
        // Its own folder can stand at the start of a path there.
        found.push(
          ...references(imported ?? "").map((path) =>
            path.startsWith("$(MSBuildThisFileDirectory)")
              ? resolvePath(folder, path.slice("$(MSBuildThisFileDirectory)".length))
              : path,
          ),
        );
      }
    }
    const wanted = decode(expected);
    const full = resolvePath(host, names.host, wanted);
    if (!found.some((path) => path === wanted || path === full)) {
      reportDiagnostic(program, {
        code: "host-reference-stale",
        format: { path: project, expected },
        target: NoTarget,
      });
    }
  }
  const solution = resolvePath(host, `${names.solution}.slnx`);
  const listing = tests ? await read(program, solution) : undefined;
  const test = `${names.tests}/${names.tests}.csproj`;
  if (listing !== undefined && !decode(listing).includes(test)) {
    reportDiagnostic(program, {
      code: "solution-missing-project",
      format: { path: solution, expected: test },
      target: NoTarget,
    });
  }
}

/** Settings as .NET reads them, which may hold comments and trailing commas. */
function settings(content: string): unknown {
  // Strings are kept whole, so that what looks like a comment inside one is not removed.
  const token = /"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\/|,(?=\s*[}\]])/g;
  const plain = content.replace(token, (found) => (found.startsWith('"') ? found : ""));
  try {
    return JSON.parse(plain.replace(/,(?=\s*[}\]])/g, ""));
  } catch {
    return undefined;
  }
}

/** Whether settings have a section, whose names .NET compares without case and splits at ":". */
function hasSection(found: unknown, path: string[]): boolean {
  if (path.length === 0) return true;
  if (typeof found !== "object" || found === null) return false;
  return Object.entries(found).some(([key, value]) => {
    const parts = key.toLowerCase().split(":");
    return (
      parts.every((part, index) => part === path[index]) &&
      hasSection(value, path.slice(parts.length))
    );
  });
}

/**
 * Reports schemes that the settings of an existing host do not name. They may be configured another
 * way, such as by environment variables, but the host will not start without them.
 */
export async function checkSettings(
  program: Program,
  host: string,
  names: ProjectNames,
  schemes: string[],
): Promise<void> {
  const path = resolvePath(host, names.host, "appsettings.json");
  const found = await Promise.all(
    [path, resolvePath(host, names.host, "appsettings.Development.json")].map((file) =>
      read(program, file),
    ),
  );
  if (found[0] === undefined) return;
  const parsed = found.map((content) => settings(content ?? "{}"));
  for (const scheme of schemes) {
    const section = `authentication:schemes:${scheme.toLowerCase()}`.split(":");
    if (!parsed.some((one) => hasSection(one, section))) {
      reportDiagnostic(program, {
        code: "host-authentication-missing",
        format: { path, scheme },
        target: NoTarget,
      });
    }
  }
}
