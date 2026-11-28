import {
  emitFile,
  getRelativePathFromDirectory,
  resolvePath,
  type EmitContext,
} from "@typespec/compiler";
import type { AspNetEmitterOptions } from "./lib.js";
import { collectModel } from "./model/collect.js";
import { assignNames } from "./naming/names.js";
import { resolveOptions } from "./options.js";
import { renderApiSetup } from "./render/shared/api-setup.js";
import { renderConverters } from "./render/shared/converters.js";
import { renderJsonSetup } from "./render/shared/json-setup.js";
import { renderModels } from "./render/shared/models.js";
import { renderHttpRequestContext, renderRequestContext } from "./render/shared/request-context.js";
import { renderServices } from "./render/shared/services.js";
import { renderValidation } from "./render/shared/validation.js";
import { projectNames } from "./scaffold/names.js";
import { generatedProject, scaffoldFiles } from "./scaffold/projects.js";
import { writeOnce } from "./scaffold/write.js";

export async function $onEmit(context: EmitContext<AspNetEmitterOptions>) {
  if (context.program.compilerOptions.noEmit) {
    return;
  }
  const options = resolveOptions(context);
  if (!options) {
    return;
  }

  const model = collectModel(context.program);
  const projects = projectNames(options.projectName);
  const names = assignNames(context.program, model, options.rootNamespace, [
    `${projects.api}ApiExtensions`,
  ]);
  const files = [
    {
      path: "Serialization/Converters.cs",
      content: renderConverters(options.rootNamespace),
    },
    { path: "Serialization/JsonSetup.cs", content: renderJsonSetup(options.rootNamespace) },
    { path: "Validation/Attributes.cs", content: renderValidation(options.rootNamespace) },
    ...renderModels(context.program, model, names, options),
    ...renderServices(context.program, model, names, options),
  ];
  if (names.services.length > 0) {
    files.push(
      { path: "IRequestContext.cs", content: renderRequestContext(options.rootNamespace) },
      {
        path: "Requests/HttpRequestContext.cs",
        content: renderHttpRequestContext(options.rootNamespace),
      },
    );
  }
  files.push({
    path: `${projects.api}ApiExtensions.cs`,
    content: renderApiSetup(options.rootNamespace, projects.api, names.services.length > 0),
  });
  // Nothing is written when the spec holds something that cannot be generated.
  if (context.program.hasError()) {
    return;
  }
  const project = generatedProject(projects);
  const generated = [
    project,
    ...files.map((file) => ({ ...file, path: `${projects.generated}/${file.path}` })),
  ];
  for (const file of generated) {
    await emitFile(context.program, {
      path: resolvePath(context.emitterOutputDir, file.path),
      content: file.content,
    });
  }
  if (!options.scaffoldHost) {
    return;
  }
  const root = context.program.projectRoot;
  const host = resolvePath(root, options.hostOutputDir);
  const reference = getRelativePathFromDirectory(
    host,
    resolvePath(root, context.emitterOutputDir, project.path),
    false,
  );
  for (const file of scaffoldFiles(
    projects,
    options.rootNamespace,
    reference,
    options.scaffoldTests,
  )) {
    await writeOnce(context.program, resolvePath(host, file.path), file.content);
  }
}
