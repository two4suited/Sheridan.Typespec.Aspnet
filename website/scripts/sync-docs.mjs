// Copies repository documents into the site, so each is written in one place.
// The output is ignored by git.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const site = fileURLToPath(new URL("..", import.meta.url));
const root = join(site, "..");
const content = join(site, "src/content/docs");
const repository = "https://github.com/two4suited/openapi.gen.serverside/blob/main";

const folder = (path) => readdirSync(join(root, path)).filter((name) => name.endsWith(".md"));

// Repository path of each copied document, mapped to its page.
const pages = new Map([["docs/architecture.md", "architecture"]]);
for (const section of ["decisions", "releases"]) {
  for (const name of folder(`docs/${section}`)) {
    const page = name === "README.md" ? `${section}/index` : `${section}/${name.slice(0, -3)}`;
    pages.set(`docs/${section}/${name}`, page);
  }
}
pages.set("README.md", "options");

/** The site address of a page. Starlight drops dots from file names in addresses. */
function address(page) {
  return `/${page.replace(/(^|\/)index$/, "").replaceAll(".", "")}/`.replace("//", "/");
}

/** Points relative links at the site page for the target, or at the repository. */
function rewriteLinks(source, text) {
  return text.replace(/\]\((?![a-z]+:|#)([^)\s]+)\)/gi, (_, link) => {
    const [path, anchor] = link.split("#");
    const target = posix.normalize(posix.join(posix.dirname(source), path));
    // The README is only partly copied, so links to it keep pointing at its options.
    const page = pages.get(target);
    const url = page ? address(page) : `${repository}/${target}`;
    return `](${url}${anchor && !(page === "options") ? `#${anchor}` : ""})`;
  });
}

function write(page, title, body) {
  const path = join(content, `${page}.md`);
  mkdirSync(dirname(path), { recursive: true });
  const order = page.endsWith("/index") ? "sidebar:\n  order: 0\n  label: Overview\n" : "";
  writeFileSync(path, `---\ntitle: ${JSON.stringify(title)}\n${order}---\n\n${body.trim()}\n`);
}

for (const generated of ["decisions", "releases", "architecture.md", "options.md"]) {
  rmSync(join(content, generated), { recursive: true, force: true });
}

for (const [source, page] of pages) {
  const text = readFileSync(join(root, source), "utf8").replaceAll("\r\n", "\n");
  if (page === "options") {
    const section = text.split(/^## /m).find((part) => part.startsWith("Options\n"));
    if (!section) {
      throw new Error('README.md has no "## Options" section.');
    }
    // The section ends with a pointer for contributors, which the site does not need.
    const options = section.slice("Options\n".length).split("\nTo work on it")[0];
    write(page, "Options", rewriteLinks(source, options));
    continue;
  }
  // Front matter is replaced; the first heading becomes the page title.
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, "");
  // Release notes are used as release bodies, so they have no heading: the file name is the title.
  const version = source.match(/releases\/(v[^/]+)\.md$/)?.[1];
  const heading = body.match(/^# (.+)$/m) ?? (version && ["", version]);
  if (!heading) {
    throw new Error(`${source} has no title.`);
  }
  const status = text.match(/^---\n[\s\S]*?^status: (\S+)$/m)?.[1];
  const number = source.match(/decisions\/(\d{4})-/)?.[1];
  const title = (number ? `${number}: ` : "") + heading[1].replaceAll("`", "");
  const note = status ? `Status: **${status}**\n\n` : "";
  write(page, title, note + rewriteLinks(source, body.replace(heading[0], "")));
}
console.log(`Copied ${pages.size} documents.`);
