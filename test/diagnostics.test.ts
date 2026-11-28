import { expectDiagnostics } from "@typespec/compiler/testing";
import { describe, it } from "vitest";
import { EmitterTester } from "./tester.js";

describe("diagnostics", () => {
  it("reports an error in the spec", async () => {
    const diagnostics = await EmitterTester.diagnose("model Widget { owner: Missing; }");

    expectDiagnostics(diagnostics, { code: "invalid-ref" });
  });

  it("rejects an unknown emitter option", async () => {
    const diagnostics = await EmitterTester.diagnose("namespace Demo;", {
      compilerOptions: { options: { "typespec-aspnet": { nope: true } } },
    });

    expectDiagnostics(diagnostics, { code: "invalid-schema" });
  });
});
