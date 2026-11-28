import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { $lib } from "../dist/src/lib.js";

const page = readFileSync(
  new URL("../website/src/content/docs/diagnostics.md", import.meta.url),
  "utf8",
);

describe("diagnostics documentation", () => {
  it.each(Object.entries($lib.diagnostics))("lists %s with its severity", (code, definition) => {
    const row = page.split("\n").find((line) => line.startsWith(`| \`${code}\` |`));

    expect(row, `Add ${code} to the diagnostics page`).toBeDefined();
    expect(row!.toLowerCase()).toContain(`| ${definition.severity} |`);
  });
});
