// Copies repository documents into the site, so each is written in one place.
// The output is ignored by git.
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const site = fileURLToPath(new URL("..", import.meta.url));
const root = join(site, "..");
const content = join(site, "src/content/docs");
const repository = "https://github.com/two4suited/Sheridan.Typespec.Aspnet";

const folder = (path) => readdirSync(join(root, path)).filter((name) => name.endsWith(".md"));

// Repository path of each copied document, mapped to its page.
const pages = new Map([["docs/architecture.md", "architecture"]]);
// Written for the site, so it is linked to but not copied.
const sitePages = new Map(
  ["conformance", "diagnostics"].map((page) => [`website/src/content/docs/${page}.md`, page]),
);
for (const section of ["decisions", "releases"]) {
  for (const name of folder(`docs/${section}`)) {
    const page = name === "README.md" ? `${section}/index` : `${section}/${name.slice(0, -3)}`;
    pages.set(`docs/${section}/${name}`, page);
  }
}
pages.set("README.md", "options");

/**
 * The day each version was tagged, in UTC. A release is made by pushing its tag, so this is its
 * release date. A lightweight tag gives the date of its commit. A clone without tags,
 * and notes that are not released yet, give no date.
 */
const released = new Map(
  execFileSync(
    "git",
    [
      "-C",
      root,
      "for-each-ref",
      "--format=%(refname:short) %(creatordate:iso-strict)",
      "refs/tags",
    ],
    { encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [tag, date] = line.split(" ");
      return [tag, new Date(date).toISOString().slice(0, 10)];
    }),
);

/** The list of released versions and their dates, newest first, for the releases overview. */
function releaseDates() {
  const rows = folder("docs/releases")
    .map((name) => name.slice(0, -3))
    .filter((version) => released.has(version))
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
    .map(
      (version) => `| [${version}](${address(`releases/${version}`)}) | ${released.get(version)} |`,
    );
  return rows.length
    ? `\n\n## Release dates\n\n| Version | Released |\n|---|---|\n${rows.join("\n")}\n`
    : "";
}

/** The site address of a page. Starlight drops dots from file names in addresses. */
function address(page) {
  return `/${page.replace(/(^|\/)index$/, "").replaceAll(".", "")}/`.replace("//", "/");
}

/** The address to use for a relative link found in the repository document `source`. */
function resolve(source, link, isImage) {
  const [path, anchor] = link.split("#");
  const target = path.startsWith("/")
    ? posix.normalize(path.slice(1))
    : posix.normalize(posix.join(posix.dirname(source), path));
  // The README is only partly copied, so links to it keep pointing at its options.
  // Diagrams are served by the site itself.
  if (isImage && target.startsWith("docs/images/")) {
    if (!existsSync(join(root, target))) throw new Error(`${source} shows missing ${target}.`);
    return target.slice("docs".length);
  }
  const page = pages.get(target) ?? sitePages.get(target);
  if (page === "options") return address(page);
  const url = page ? address(page) : `${repository}/${isImage ? "raw" : "blob"}/main/${target}`;
  return anchor ? `${url}#${anchor}` : url;
}

// A fenced block or inline code, which must stay as written, or else an inline link or image.
const codeOrLink =
  /(^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\2[`~]*[ \t]*$|(`+)(?:(?!\3)[^\n])+\3)|(!?)(\[(?:`[^`\n]*`|[^\]\n])*\])\(([^)\s]+)\)/gm;

/**
 * Points relative links at the site page for the target, or at the repository. Reference-style,
 * titled and angle-bracket links are left alone, and the link check then fails on them.
 */
function rewriteLinks(source, text) {
  return text.replace(codeOrLink, (match, code, fence, ticks, bang, label, link) => {
    if (code || /^([a-z][a-z0-9+.-]*:|#)/i.test(link)) return match;
    return `${bang}${label}(${resolve(source, link, bang === "!")})`;
  });
}

/**
 * The status line of a decision record, with the record that replaces it as a link: statuses name
 * it by link, or by number alone.
 */
function statusOf(source, frontMatter) {
  const status = frontMatter?.match(/^status: (.+)$/m)?.[1].trim();
  if (!status) throw new Error(`${source} has no status.`);
  const linked = status.replace(
    /(superseded (?:in part )?by )(?:ADR )?(\d{4})\b/g,
    (_, by, number) => {
      const name = folder("docs/decisions").find((file) => file.startsWith(`${number}-`));
      if (!name) throw new Error(`${source} is superseded by ${number}, which does not exist.`);
      return `${by}[${number}](${name})`;
    },
  );
  return rewriteLinks(source, linked);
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

rmSync(join(site, "public/images"), { recursive: true, force: true });
cpSync(join(root, "docs/images"), join(site, "public/images"), { recursive: true });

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
  const frontMatter = text.match(/^---\n([\s\S]*?)\n---\n/);
  const body = frontMatter ? text.slice(frontMatter[0].length) : text;
  // Release notes are used as release bodies, so they have no heading: the file name is the title.
  const version = source.match(/releases\/(v[^/]+)\.md$/)?.[1];
  const heading = version ? ["", version] : body.match(/^# (.+)$/m);
  if (!heading) {
    throw new Error(`${source} has no title.`);
  }
  const number = source.match(/decisions\/(\d{4})-/)?.[1];
  const title = (number ? `${number}: ` : "") + heading[1].replaceAll("`", "");
  let note = number ? `Status: **${statusOf(source, frontMatter?.[1])}**\n\n` : "";
  if (released.has(version)) {
    note = `Released ${released.get(version)}.\n\n`;
  }
  const content = heading[0] ? body.replace(heading[0], "") : body;
  const dates = page === "releases/index" ? releaseDates() : "";
  write(page, title, note + rewriteLinks(source, content) + dates);
}
console.log(`Copied ${pages.size} documents.`);
