import { getRelativePathFromDirectory } from "@typespec/compiler";

/**
 * True when `path` is `folder` or lies within it. Both must be absolute.
 *
 * Case is ignored because the default file systems on macOS and Windows ignore it. On a
 * case-sensitive file system this also rejects folders differing only in case. Symbolic links
 * are not resolved.
 */
export function isInside(folder: string, path: string): boolean {
  const relative = getRelativePathFromDirectory(folder, path, true);
  // An absolute result means the two share no root, such as different Windows drives.
  return relative !== ".." && !relative.startsWith("../") && !/^([a-z]:|\/)/i.test(relative);
}
