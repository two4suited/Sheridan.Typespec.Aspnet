// The record of what was generated, so that only files this emitter wrote are ever deleted.
import { getDirectoryPath, joinPaths, NoTarget, type Program } from "@typespec/compiler";
import { reportDiagnostic } from "../lib.js";
import { listed } from "./write.js";

export const manifestName = ".sheridan-typespec-aspnet-manifest.json";

/** The manifest of the generated files, which are relative to the generated project. */
export function renderManifest(files: string[]): string {
  return `${JSON.stringify({ version: 1, files: [...files].sort() }, null, 2)}\n`;
}

const missing = (error: unknown) => (error as { code?: string }).code === "ENOENT";

async function read(program: Program, path: string): Promise<string | undefined> {
  try {
    return (await program.host.readFile(path)).text;
  } catch (error) {
    if (missing(error)) return undefined;
    throw error;
  }
}

/** True for a plain relative path that stays inside its folder. */
function inside(path: unknown): path is string {
  return (
    typeof path === "string" &&
    !/^([A-Za-z]:|[\\/])|\\|\0/.test(path) &&
    path.split("/").every((part) => part !== "" && part !== "." && part !== "..")
  );
}

/** The files a manifest lists, or undefined when it cannot be understood. */
function entries(text: string): string[] | undefined {
  try {
    const { version, files } = JSON.parse(text) as { version?: unknown; files?: unknown };
    return version === 1 && Array.isArray(files) && files.every(inside) ? files : undefined;
  } catch {
    return undefined;
  }
}

/**
 * True when a file is where its path says: neither it nor a folder above it is a link. Case does
 * not count, as a file system that ignores it may answer with the case a file had before.
 */
async function within(program: Program, path: string, root: string): Promise<boolean> {
  const real = await program.host.realpath(path);
  const expected = `${await program.host.realpath(root)}${path.slice(root.length)}`;
  const plain = (found: string) => found.replaceAll("\\", "/").toLowerCase();
  return plain(real) === plain(expected);
}

/**
 * Reports each place a file is to be generated that holds something this emitter did not write.
 * Returns true when there is none, so that the files can be written.
 */
export async function checkOverwrites(
  program: Program,
  folder: string,
  files: string[],
): Promise<boolean> {
  const found = await Promise.all(
    files.map(async (file) => {
      const path = joinPaths(folder, file);
      return (await replaceable(program, path, folder)) ? undefined : path;
    }),
  );
  for (const path of found) {
    if (path !== undefined) {
      reportDiagnostic(program, { code: "file-not-generated", format: { path }, target: NoTarget });
    }
  }
  return found.every((path) => path === undefined);
}

/**
 * True when a file can be written at the path without losing anything or leaving the folder: what is
 * there is nothing, or a generated file, and no link leads to it.
 */
async function replaceable(program: Program, path: string, folder: string): Promise<boolean> {
  try {
    const content = await read(program, path);
    if (content !== undefined) {
      return isGenerated(content) && (await within(program, path, folder));
    }
    // The nearest thing above a missing file says where it would be written.
    for (let at = path; at.length > folder.length; at = getDirectoryPath(at)) {
      // Writing through a dangling link would create a file somewhere else.
      if (await listed(program, at)) return at !== path && (await within(program, at, folder));
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Deletes the files of the last compile that are no longer generated. A file is deleted only when
 * the manifest lists it, it still starts as a generated file does, and no link leads to it. Folders
 * left empty go too.
 */
export async function deleteStale(
  program: Program,
  folder: string,
  current: string[],
): Promise<void> {
  const manifest = joinPaths(folder, manifestName);
  const unreadable = () =>
    reportDiagnostic(program, {
      code: "manifest-unreadable",
      format: { path: manifest },
      target: NoTarget,
    });
  let text: string | undefined;
  try {
    text = await read(program, manifest);
  } catch {
    return unreadable();
  }
  if (text === undefined) return;
  const previous = entries(text);
  if (!previous) return unreadable();
  const keep = new Set(current);
  for (const file of previous.filter((path) => !keep.has(path))) {
    const path = joinPaths(folder, file);
    // Whatever is wrong with one file, it is left and the compile goes on.
    try {
      await deleteFile(program, path, folder);
    } catch {
      reportDiagnostic(program, { code: "stale-file-kept", format: { path }, target: NoTarget });
    }
  }
}

/** Deletes one stale file, throwing when it must be left. */
async function deleteFile(program: Program, path: string, folder: string): Promise<void> {
  const content = await read(program, path);
  if (content === undefined) return;
  if (!isGenerated(content) || !(await within(program, path, folder))) {
    throw new Error("Not a generated file in its place.");
  }
  if (program.compilerOptions.dryRun) return;
  // Another compile may be deleting the same files.
  try {
    await program.host.rm(path, {});
  } catch (error) {
    if (!missing(error)) throw error;
  }
  await deleteEmptyFolders(program, getDirectoryPath(path), folder);
}

/** True for the content of a file this emitter writes. */
function isGenerated(content: string): boolean {
  return /^\uFEFF?(\/\/ <auto-generated\/>\r?\n\/\/ |<!-- )Generated by /.test(content);
}

async function deleteEmptyFolders(program: Program, from: string, root: string): Promise<void> {
  for (let folder = from; folder.length > root.length; folder = getDirectoryPath(folder)) {
    try {
      if ((await program.host.readDir(folder)).length > 0) return;
      await program.host.rm(folder, { recursive: true });
    } catch (error) {
      if (missing(error)) continue;
      throw error;
    }
  }
}
