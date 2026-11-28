// Rules a tag must meet before a release is created. Used by the release workflow:
//   node scripts/release-check.mjs v1.2.3
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// From semver.org, without build metadata: numbers have no leading zeros.
const versionPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-(0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(\.(0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?$/;
const headings = ["Highlights", "Changes", "Breaking changes", "Known issues"];

/** Returns what is wrong with releasing `tag`, as messages. Empty means it can be released. */
export function checkRelease({ tag, version, notes }) {
  const tagVersion = tag.startsWith("v") ? tag.slice(1) : "";
  if (!versionPattern.test(tagVersion)) {
    return [`Tag "${tag}" is not of the form vX.Y.Z or vX.Y.Z-label.N.`];
  }

  const problems = [];
  if (tagVersion !== version) {
    problems.push(`Tag "${tag}" does not match the package.json version "${version}".`);
  }
  if (notes === undefined) {
    problems.push(`Release notes docs/releases/${tag}.md are missing.`);
    return problems;
  }

  const sections = new Map(
    notes
      .split(/^## /m)
      .slice(1)
      .map((section) => {
        const [heading, ...body] = section.split("\n");
        return [heading.trim(), body.join("\n").trim()];
      }),
  );
  for (const heading of headings) {
    if (!sections.get(heading)) {
      problems.push(`Release notes need a "## ${heading}" section with text.`);
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const tag = process.argv[2] ?? "";
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  // Read the notes only for a well-formed tag, so a tag cannot name another file.
  const path = join(root, "docs/releases", `${tag}.md`);
  const wellFormed = tag.startsWith("v") && versionPattern.test(tag.slice(1));
  const notes = wellFormed && existsSync(path) ? readFileSync(path, "utf8") : undefined;

  const problems = checkRelease({ tag, version, notes });
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  const prerelease = version.includes("-");
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `prerelease=${prerelease}\n`);
  }
  console.log(`${tag} can be released${prerelease ? " as a pre-release" : ""}.`);
}
