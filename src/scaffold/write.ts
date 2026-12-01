import { getBaseFileName, getDirectoryPath, type Program } from "@typespec/compiler";

/** True when the folder lists the name, as it does for a link whose target is missing. */
export async function listed(program: Program, path: string): Promise<boolean> {
  try {
    const entries = await program.host.readDir(getDirectoryPath(path));
    return entries.includes(getBaseFileName(path));
  } catch {
    return false;
  }
}

/** Writes a file that belongs to the developer: only when there is nothing of that name. */
export async function writeOnce(program: Program, path: string, content: string): Promise<void> {
  try {
    await program.host.stat(path);
    return;
  } catch (error) {
    if ((error as { code?: string }).code !== "ENOENT") throw error;
  }
  // Writing through a dangling link would create a file somewhere else.
  if ((await listed(program, path)) || program.compilerOptions.dryRun) return;
  await program.host.mkdirp(getDirectoryPath(path));
  await program.host.writeFile(path, content);
}
