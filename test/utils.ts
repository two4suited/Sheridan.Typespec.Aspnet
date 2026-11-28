import { ok } from "node:assert";
import { EmitterTester } from "./tester.js";

/** Emits a spec, failing on any diagnostic, and returns the files keyed by relative path. */
export async function emit(code: string): Promise<Record<string, string>> {
  const { outputs } = await EmitterTester.compile(code);
  return outputs;
}

/** Returns one emitted file, listing what was emitted when it is missing. */
export function getFile(outputs: Record<string, string>, path: string): string {
  const content = outputs[path];
  ok(
    content !== undefined,
    `Expected "${path}" to be emitted. Emitted: ${Object.keys(outputs).join(", ") || "nothing"}`,
  );
  return content;
}
