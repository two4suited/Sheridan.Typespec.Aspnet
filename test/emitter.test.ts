import { describe, expect, it } from "vitest";
import { emit, getFile } from "./utils.js";

describe("emitter", () => {
  it("emits only the placeholder file", async () => {
    const outputs = await emit("@service namespace Demo;");

    expect(Object.keys(outputs)).toEqual(["Placeholder.cs"]);
  });

  it("writes the expected content", async () => {
    const outputs = await emit("@service namespace Demo;");

    await expect(getFile(outputs, "Placeholder.cs")).toMatchFileSnapshot(
      "snapshots/Placeholder.cs",
    );
  });
});
