import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

/** Tests load the built emitter, so refuse to run when it is missing or older than the source. */
export default function checkBuild() {
  const built = join(root, "dist/src/index.js");
  const builtAt = existsSync(built) ? statSync(built).mtimeMs : 0;
  const stale = readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" }).filter(
    (file) => statSync(join(root, "src", file)).mtimeMs > builtAt,
  );

  if (stale.length > 0) {
    throw new Error(`The build is out of date (${stale.join(", ")}). Run "npm run build".`);
  }
}
