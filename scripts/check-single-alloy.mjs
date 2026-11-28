// Two copies of @alloy-js/core in one process break rendering, so fail if the lockfile has more.
import { readFileSync } from "node:fs";

const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
const copies = Object.keys(lock.packages).filter((path) =>
  path.endsWith("node_modules/@alloy-js/core"),
);

if (copies.length !== 1) {
  console.error(`Expected one @alloy-js/core, found ${copies.length}:\n${copies.join("\n")}`);
  process.exit(1);
}
console.log(`One @alloy-js/core: ${lock.packages[copies[0]].version}`);
