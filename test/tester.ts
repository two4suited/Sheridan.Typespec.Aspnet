import { resolvePath } from "@typespec/compiler";
import { createTester } from "@typespec/compiler/testing";
import { fileURLToPath } from "node:url";

const packageRoot = resolvePath(fileURLToPath(import.meta.url), "../..");

/** Compiles specs with this library and its HTTP dependency available. */
export const Tester = createTester(packageRoot, {
  libraries: ["@typespec/http", "typespec-aspnet"],
});

/** Compiles specs and runs the built emitter. */
export const EmitterTester = Tester.emit("typespec-aspnet");
