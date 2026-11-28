// Emits every sample spec, then builds and tests the C# with warnings as errors.
// Needs a built emitter (npm run build) and `dotnet` on the PATH.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const tsp = join(root, "node_modules/@typespec/compiler/cmd/tsp.js");
const tests = "test/dotnet/CompileCheck.Tests";

function run(command, args) {
  execFileSync(command, args, { cwd: root, stdio: "inherit" });
}

const samples = readdirSync(join(root, "samples"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
if (samples.length === 0) {
  throw new Error("No samples found.");
}

try {
  for (const sample of samples) {
    console.log(`\n== ${sample}`);
    const output = join(root, "tsp-output/samples", sample);
    rmSync(output, { recursive: true, force: true });
    run(process.execPath, [
      tsp,
      "compile",
      `samples/${sample}`,
      "--emit",
      "typespec-aspnet",
      "--output-dir",
      output,
    ]);

    // An empty folder would compile cleanly and prove nothing.
    const emitted = existsSync(output)
      ? readdirSync(output, { recursive: true }).filter((file) => file.endsWith(".cs"))
      : [];
    if (emitted.length === 0) {
      throw new Error(`Sample "${sample}" emitted no C# files.`);
    }

    // Not incremental: each sample swaps the whole set of source files.
    run("dotnet", ["build", tests, "--no-incremental", `-p:GeneratedDir=${output}`]);
    run("dotnet", ["test", tests, "--no-build", `-p:GeneratedDir=${output}`]);
  }
} catch (error) {
  // The failing command has already printed its own errors.
  console.error(`\nFailed: ${error.message}`);
  process.exit(1);
}
console.log(`\nCompiled ${samples.length} sample(s).`);
