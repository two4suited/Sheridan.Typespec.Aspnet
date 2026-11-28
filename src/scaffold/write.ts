import { getDirectoryPath, type Program } from "@typespec/compiler";

/** Writes a file that belongs to the developer: only when there is none. */
export async function writeOnce(program: Program, path: string, content: string): Promise<void> {
  try {
    await program.host.stat(path);
    return;
  } catch (error) {
    if ((error as { code?: string }).code !== "ENOENT") throw error;
  }
  if (program.compilerOptions.dryRun) return;
  await program.host.mkdirp(getDirectoryPath(path));
  await program.host.writeFile(path, content);
}
