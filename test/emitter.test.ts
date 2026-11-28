import { describe, expect, it } from "vitest";
import { emit, getFile } from "./utils.js";

describe("emitter", () => {
  it("emits only the converters so far", async () => {
    const outputs = await emit("@service namespace Demo;");

    expect(Object.keys(outputs)).toEqual([
      "Demo.Generated/.sheridan-typespec-aspnet-manifest.json",
      "Demo.Generated/Demo.Generated.csproj",
      "Demo.Generated/Serialization/Converters.cs",
      "Demo.Generated/Serialization/JsonSetup.cs",
      "Demo.Generated/Validation/Attributes.cs",
      "Demo.Generated/DemoApiExtensions.cs",
    ]);
  });

  it("writes the expected content", async () => {
    const outputs = await emit("@service namespace Demo;");

    await expect(getFile(outputs, "Serialization/Converters.cs")).toMatchFileSnapshot(
      "snapshots/Converters.cs",
    );
  });
});
