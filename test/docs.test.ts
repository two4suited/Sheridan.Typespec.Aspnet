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

describe("consumer skill", () => {
  const skill = readFileSync(
    new URL("../.claude/skills/typespec-aspnet/SKILL.md", import.meta.url),
    "utf8",
  );
  const feature = /multipart|stream|json lines|server-sent|\bsse\b/i;
  const denial =
    /\b(not|never|cannot|can't|isn't|aren't)\b[^.]*\b(generated?|supported?|available)\b|unsupported|\brefused\b/i;
  /** What the emitter still refuses, which the skill may say. */
  const refused = [
    "Among multipart bodies: parts with headers of their own, unnamed parts, two parts of one name, nullable parts, union parts with a scalar case, nested multipart and `multipart/mixed`",
    "Among streams: events sent by a client, two event streams in one operation and a stream spread into a model (`...SSEStream<E>`)",
  ];
  /** The sentences saying that multipart bodies or streams as a whole are not generated. */
  const denials = (text: string) =>
    refused
      .reduce((rest, shapes) => rest.replace(shapes, ""), text)
      .split(/\n|(?<=[.;])\s/)
      .filter((sentence) => feature.test(sentence) && denial.test(sentence));

  it("says that multipart bodies and streams are generated", () => {
    expect(skill).toContain(
      "Multipart bodies and JSON Lines / server-sent event (SSE) streams are generated",
    );
  });

  it("does not say that multipart bodies or streams are not generated", () => {
    expect(denials(skill)).toEqual([]);
  });

  it.each([
    "- Not generated yet: **multipart bodies and streaming** (reported as `unsupported-type`).",
    "| `unsupported-type` | Multipart/streaming body or similar; change the spec |",
    "Server-sent events are not supported.",
  ])("would report %s", (claim) => {
    expect(denials(claim)).toHaveLength(1);
  });

  it("names the refused shapes under unsupported-type", () => {
    const row = skill.split("\n").find((line) => line.startsWith("| `unsupported-type` |"));

    for (const shapes of refused) expect(row).toContain(shapes);
  });
});
