import { describe, expect, it } from "vitest";
import { getFile } from "./utils.js";

describe("getFile", () => {
  it("names the emitted files when one is missing", () => {
    expect(() => getFile({ "A.cs": "" }, "B.cs")).toThrow("Emitted: A.cs");
  });
});
