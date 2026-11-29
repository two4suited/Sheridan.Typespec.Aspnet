// Runs the scenarios of @typespec/http-specs against the emitter, in both styles, and reports which
// pass. Compare with test/conformance/expected.json, which lists what does not.
//
// `npm run conformance` generates every scenario spec, which needs only Node.
// `npm run conformance:serve` also builds each, serves it and has Spector call it, which needs
// `dotnet`. Both need a built emitter (npm run build).
//
// `--update` writes what was found as the expected outcome. Give spec folders, such as
// `type/array`, to run only those.
import { spawn } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expandDyns } from "@typespec/spec-api";

const root = fileURLToPath(new URL("..", import.meta.url));
const tsp = join(root, "node_modules/@typespec/compiler/cmd/tsp.js");
const spector = join(root, "node_modules/@typespec/spector/cmd/cli.mjs");
const library = join(root, "node_modules/@typespec/http-specs");
const output = join(root, "tsp-output/conformance");
const expectedFile = join(root, "test/conformance/expected.json");
const styles = ["minimal", "controllers"];

const args = process.argv.slice(2);
const serving = args.includes("--serve");
const update = args.includes("--update");
const named = args.filter((arg) => !arg.startsWith("--"));

const all = readdirSync(join(library, "specs"), { recursive: true })
  .map((path) => path.replaceAll("\\", "/"))
  .filter((path) => path.endsWith("/main.tsp"))
  .map((path) => dirname(path))
  .sort();
// Nothing is left out without a word, as an upgrade that moves the mock APIs would otherwise do.
const unmocked = all.filter((spec) => !existsSync(mockFile(spec)));
if (all.length === 0 || unmocked.length > 0) {
  throw new Error(`No scenarios found, or no mock APIs for: ${unmocked.join(", ")}`);
}
const unknown = named.filter((name) => !all.includes(name));
if (unknown.length > 0) throw new Error(`No such scenario spec: ${unknown.join(", ")}`);
const specs = named.length > 0 ? named : all;

/** Processes still running, stopped however the run ends. */
const children = new Set();
process.on("exit", () => children.forEach((child) => child.kill()));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1));

function mockFile(spec) {
  return join(library, "dist/specs", spec, "mockapi.js");
}

function run(command, commandArgs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, { cwd: root, ...options });
    children.add(child);
    let text = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => (text += data));
    child.on("error", reject);
    child.on("close", (code) => {
      children.delete(child);
      resolve({ code, text });
    });
  });
}

/** The calls a spec's scenarios make, each with the response it expects. */
async function calls(spec) {
  const { Scenarios } = await import(pathToFileURL(mockFile(spec)).href);
  return Object.entries(Scenarios).flatMap(([name, scenario]) =>
    scenario.apis.map((api) => ({ name, api })),
  );
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer().on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** What the host's services answer, in a form it reads. */
function expectations(found, baseUrl) {
  const config = { baseUrl };
  const text = (value) => (Array.isArray(value) ? value.map(String) : [String(value)]);
  return found.map(({ api }) => {
    const query = expandDyns(api.request?.query ?? {}, config);
    const headers = expandDyns(api.response.headers ?? {}, config);
    const sent = expandDyns(api.request?.headers ?? {}, config);
    const body = api.response.body;
    const raw = body?.rawContent;
    const content =
      raw === undefined || typeof raw === "string" || Buffer.isBuffer(raw)
        ? raw
        : raw.resolve
          ? JSON.stringify(raw.resolve(config))
          : raw.serialize(config);
    let path = api.uri;
    for (const [key, value] of Object.entries(api.request?.pathParams ?? {})) {
      path = path.replaceAll(`:${key}`, String(value));
    }
    return {
      method: api.method,
      path: path.replaceAll("\\:", ":").split("?")[0],
      query: Object.fromEntries(Object.entries(query).map(([key, value]) => [key, text(value)])),
      requestHeaders: Object.fromEntries(
        Object.entries(sent).map(([key, value]) => [key, String(value)]),
      ),
      status: api.response.status,
      headers: Object.fromEntries(
        Object.entries(headers).map(([key, value]) => [key, String(value)]),
      ),
      contentType: body?.contentType,
      body: content === undefined ? null : Buffer.from(content).toString("base64"),
    };
  });
}

/** Runs the emitter on a spec, giving the codes of the errors that stopped it. */
async function generate(spec, style, folder) {
  const option = (name, value) => ["--option", `sheridan-typespec-aspnet.${name}=${value}`];
  const result = await run(process.execPath, [
    tsp,
    "compile",
    join(library, "specs", spec),
    "--emit",
    root,
    "--output-dir",
    folder,
    ...option("style", style),
    ...option("project-name", "Spec"),
    ...option("scaffold-host", false),
    "--pretty",
    "false",
  ]);
  if (result.code === 0) return undefined;
  const errors = [...result.text.matchAll(/error ([@\w/-]+): (.*)/g)].map(
    ([, code, message]) => `${code.replace("sheridan-typespec-aspnet/", "")}: ${message.trim()}`,
  );
  if (errors.length === 0) throw new Error(`${spec} did not compile.\n${result.text}`);
  return [...new Set(errors)].sort();
}

/** Builds the host around a generated project, serves it and has Spector call it. */
async function serve(spec, style, folder, found) {
  const host = join(folder, "host");
  cpSync(join(root, "test/conformance/Host"), host, {
    recursive: true,
    filter: (path) => !/[\\/](bin|obj)$/.test(path),
  });
  const generated = join(folder, "sheridan-typespec-aspnet/Spec.Generated");
  const setup = join(generated, "Authentication/AuthenticationSetup.cs");
  const source = existsSync(setup) ? readFileSync(setup, "utf8") : "";
  // The schemes whose tokens a host has to say it accepts.
  const bearer = source.includes("AddJwtBearer")
    ? [.../string\[\] Schemes = \[(.*)\];/.exec(source)[1].matchAll(/"([^"]+)"/g)].map(
        ([, name]) => name,
      )
    : [];
  const build = await run("dotnet", [
    "build",
    join(host, "Host.csproj"),
    `-p:GeneratedProject=${join(generated, "Spec.Generated.csproj")}`,
    `-p:Bearer=${bearer.length > 0}`,
    "--disable-build-servers",
  ]);
  if (build.code !== 0) {
    const errors = [...build.text.matchAll(/error (\w+): (.*?)(?: \[|$)/gm)].map(
      ([, code, message]) => `${code}: ${message.replaceAll(root, "")}`,
    );
    writeFileSync(join(folder, "build.log"), build.text);
    return { build: [...new Set(errors)].sort().slice(0, 5) };
  }

  // The port is chosen first, as some expected responses hold the server's address.
  const address = `http://127.0.0.1:${await freePort()}`;
  const file = join(folder, "expectations.json");
  writeFileSync(file, JSON.stringify(expectations(found, address)));
  const child = spawn("dotnet", [join(host, "bin/Debug/net11.0/Host.dll")], {
    cwd: host,
    env: {
      ...process.env,
      ASPNETCORE_ENVIRONMENT: "Production",
      ASPNETCORE_URLS: address,
      EXPECTATIONS: file,
      ...Object.fromEntries(
        bearer.flatMap((scheme) => [
          [`Authentication__Schemes__${scheme}__Authority`, "https://login.example.com"],
          [`Authentication__Schemes__${scheme}__ValidAudiences__0`, "conformance"],
        ]),
      ),
    },
  });
  children.add(child);
  let log = "";
  try {
    const url = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(undefined), 60_000);
      const done = (found) => (clearTimeout(timer), resolve(found));
      const read = (data) => {
        log += data;
        if (log.includes("Now listening on: ")) done(address);
      };
      child.stdout.on("data", read);
      child.stderr.on("data", read);
      child.on("close", () => done(undefined));
    });
    if (!url) return { start: /Exception: (.*)/.exec(log)?.[1] ?? "The host did not start." };

    // Spector looks for the mock APIs in the folder beside the one it is given.
    const mocks = join(folder, "mocks");
    mkdirSync(join(mocks, "specs"), { recursive: true });
    mkdirSync(join(mocks, "dist"), { recursive: true });
    writeFileSync(join(mocks, "dist/package.json"), '{ "type": "module" }');
    writeFileSync(
      join(mocks, "dist/mockapi.js"),
      `export { Scenarios } from ${JSON.stringify(pathToFileURL(mockFile(spec)).href)};\n`,
    );
    const test = await run(process.execPath, [
      spector,
      "knock",
      join(mocks, "specs"),
      "--baseUrl",
      url,
    ]);
    writeFileSync(join(folder, "spector.log"), test.text);
    // eslint-disable-next-line no-control-regex
    const plain = test.text.replace(/\u001b\[[0-9;]*m/g, "");
    const marked = (mark) =>
      new Set(
        [...plain.matchAll(new RegExp(`${mark} Scenario: (\\S+)`, "g"))].map(([, name]) => name),
      );
    const failed = marked("✘");
    const passed = marked("✓");
    // A scenario Spector says nothing of has not passed.
    const unjudged = found.filter(({ name }) => !failed.has(name) && !passed.has(name));
    if (!/✓ \d+ passed/.test(plain) || unjudged.length > 0) {
      throw new Error(`${spec}: Spector did not run every scenario.\n${plain}`);
    }
    return { failed: [...failed].sort() };
  } finally {
    child.kill();
    children.delete(child);
    writeFileSync(join(folder, "host.log"), log);
  }
}

async function conform(spec, style) {
  const folder = join(output, style, spec);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const found = await calls(spec);
  const names = [...new Set(found.map(({ name }) => name))].sort();
  const errors = await generate(spec, style, folder);
  if (errors) return { spec, style, names, outcome: { generate: errors } };
  const outcome = serving ? await serve(spec, style, folder, found) : {};
  return { spec, style, names, outcome };
}

const queue = styles.flatMap((style) => specs.map((spec) => ({ spec, style })));
const results = [];
const jobs = Number(process.env.SAMPLE_JOBS) || Math.max(2, Math.floor(availableParallelism() / 3));
await Promise.all(
  Array.from({ length: jobs }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      results.push(await conform(next.spec, next.style));
    }
  }),
);
results.sort((a, b) => a.spec.localeCompare(b.spec) || a.style.localeCompare(b.style));

/** What is not as it should be, by style and spec. Generation alone says nothing of the rest. */
function shortfalls(of) {
  const found = {};
  for (const { spec, style, outcome } of of) {
    const kept = Object.fromEntries(
      Object.entries(outcome).filter(([, value]) => value && value.length > 0),
    );
    if (Object.keys(kept).length > 0) (found[style] ??= {})[spec] = kept;
  }
  return found;
}

const report = [`## HTTP specs conformance${serving ? "" : " (generation only)"}`, ""];
report.push("| Style | Specs generated | Scenarios in them" + (serving ? " | Passed |" : " |"));
report.push("|---|---:|---:|" + (serving ? "---:|" : ""));
for (const style of styles) {
  const of = results.filter((result) => result.style === style);
  const generated = of.filter(({ outcome }) => !outcome.generate);
  const count = (list) => list.reduce((sum, { names }) => sum + names.length, 0);
  const passed = generated.reduce(
    (sum, { names, outcome }) => sum + (outcome.failed ? names.length - outcome.failed.length : 0),
    0,
  );
  report.push(
    `| ${style} | ${generated.length} of ${of.length} | ${count(generated)} of ${count(of)}` +
      (serving ? ` | ${passed} |` : " |"),
  );
}
report.push("", "### Not supported", "");
for (const { spec, style, names, outcome } of results) {
  if (outcome.generate) {
    report.push(`- \`${spec}\` (${style}), ${names.length} scenarios: ${outcome.generate[0]}`);
  } else if (outcome.build) {
    report.push(`- \`${spec}\` (${style}): does not build, ${outcome.build[0]}`);
  } else if (outcome.start) {
    report.push(`- \`${spec}\` (${style}): does not start, ${outcome.start}`);
  } else if (outcome.failed?.length) {
    report.push(`- \`${spec}\` (${style}), failed: ${outcome.failed.join(", ")}`);
  }
}
const text = `${report.join("\n")}\n`;
console.log(text);
writeFileSync(join(output, "report.md"), text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);

// A run that does not serve can judge only what stopped generation.
const expected = existsSync(expectedFile) ? JSON.parse(readFileSync(expectedFile, "utf8")) : {};
const comparable = (outcome) =>
  JSON.stringify(serving ? (outcome ?? {}) : { generate: outcome?.generate });
const actual = shortfalls(results);
// An outcome expected of a spec that is gone is as wrong as a changed one.
const gone = Object.values(expected)
  .flatMap((of) => Object.keys(of))
  .filter((spec) => !all.includes(spec));
if (!update && gone.length > 0) {
  console.error(`test/conformance/expected.json names missing specs: ${gone.join(", ")}`);
  process.exitCode = 1;
}
const different = results.filter(
  ({ spec, style }) => comparable(actual[style]?.[spec]) !== comparable(expected[style]?.[spec]),
);
if (update) {
  if (!serving || named.length > 0) {
    throw new Error("--update needs --serve and every spec, to write the whole outcome.");
  }
  writeFileSync(expectedFile, `${JSON.stringify(actual, null, 2)}\n`);
  const prettier = join(root, "node_modules/prettier/bin/prettier.cjs");
  const formatted = await run(process.execPath, [prettier, "--write", expectedFile]);
  if (formatted.code !== 0) throw new Error(formatted.text);
} else if (different.length > 0) {
  for (const { spec, style } of different) {
    console.error(
      `${spec} (${style}) differs from test/conformance/expected.json:\n` +
        `  expected ${comparable(expected[style]?.[spec])}\n  found    ${comparable(actual[style]?.[spec])}`,
    );
  }
  process.exitCode = 1;
}
