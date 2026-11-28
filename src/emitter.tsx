import { emitFile, resolvePath, type EmitContext } from "@typespec/compiler";
import type { AspNetEmitterOptions } from "./lib.js";
import { collectModel } from "./model/collect.js";
import { assignNames } from "./naming/names.js";
import { resolveOptions } from "./options.js";
import { renderConverters } from "./render/shared/converters.js";

export async function $onEmit(context: EmitContext<AspNetEmitterOptions>) {
  if (context.program.compilerOptions.noEmit) {
    return;
  }
  const options = resolveOptions(context);
  if (!options) {
    return;
  }

  // Models are not rendered yet; collecting and naming report what cannot be generated.
  assignNames(context.program, collectModel(context.program), options.rootNamespace);

  await emitFile(context.program, {
    path: resolvePath(context.emitterOutputDir, "Serialization/Converters.cs"),
    content: renderConverters(options.rootNamespace),
  });
}
