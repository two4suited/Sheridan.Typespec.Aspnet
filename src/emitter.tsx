import { Output } from "@alloy-js/core";
import { SourceFile } from "@alloy-js/csharp";
import type { EmitContext } from "@typespec/compiler";
import { writeOutput } from "@typespec/emitter-framework";
import type { AspNetEmitterOptions } from "./lib.js";
import { resolveOptions } from "./options.js";

export async function $onEmit(context: EmitContext<AspNetEmitterOptions>) {
  if (context.program.compilerOptions.noEmit) {
    return;
  }

  resolveOptions(context);
  // Nothing is written when the options or the spec have errors.
  if (context.program.hasError()) {
    return;
  }

  await writeOutput(
    context.program,
    <Output>
      <SourceFile path="Placeholder.cs">// Placeholder written by typespec-aspnet.</SourceFile>
    </Output>,
    context.emitterOutputDir,
  );
}
