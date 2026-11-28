import { describe, expect, it } from "vitest";
import { checkRelease } from "../scripts/release-check.mjs";

const notes = ["Highlights", "Changes", "Breaking changes", "Known issues"]
  .map((heading) => `## ${heading}\n\nNone.\n`)
  .join("\n");

describe("checkRelease", () => {
  it.each(["1.2.3", "0.1.0-alpha.1"])("accepts %s", (version) => {
    expect(checkRelease({ tag: `v${version}`, version, notes })).toEqual([]);
  });

  it.each(["1.2.3", "v1.2", "v01.2.3", "v1.0.0-alpha.01", "v1.2.3/../x", "version"])(
    "rejects the tag %s",
    (tag) => {
      expect(checkRelease({ tag, version: "1.2.3", notes })).toEqual([
        expect.stringContaining("not of the form"),
      ]);
    },
  );

  it("rejects a version mismatch", () => {
    expect(checkRelease({ tag: "v1.2.4", version: "1.2.3", notes })).toEqual([
      expect.stringContaining("does not match"),
    ]);
  });

  it("rejects missing notes", () => {
    expect(checkRelease({ tag: "v1.2.3", version: "1.2.3", notes: undefined })).toEqual([
      expect.stringContaining("are missing"),
    ]);
  });

  it("rejects an empty or absent section", () => {
    const incomplete = notes
      .replace("## Changes\n\nNone.\n", "## Changes\n\n")
      .replace("## Known issues\n\nNone.\n", "");

    expect(checkRelease({ tag: "v1.2.3", version: "1.2.3", notes: incomplete })).toEqual([
      expect.stringContaining('"## Changes"'),
      expect.stringContaining('"## Known issues"'),
    ]);
  });

  it("accepts Windows line endings", () => {
    const windows = notes.replaceAll("\n", "\r\n");

    expect(checkRelease({ tag: "v1.2.3", version: "1.2.3", notes: windows })).toEqual([]);
  });
});
