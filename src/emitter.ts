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
import { renderEndpoints } from "./render/minimal/endpoints.js";
import { renderApiSetup } from "./render/shared/api-setup.js";
import { bindingWriter } from "./render/shared/binding.js";
import { renderConverters } from "./render/shared/converters.js";
import { renderJsonSetup } from "./render/shared/json-setup.js";
import { renderModels } from "./render/shared/models.js";
import { renderParameters } from "./render/shared/parameters.js";
import { renderHttpRequestContext, renderRequestContext } from "./render/shared/request-context.js";
import { renderRequestSelector } from "./render/shared/request-selector.js";
import { planRoutes } from "./render/shared/routes.js";
import { renderServices } from "./render/shared/services.js";
import { hasDeprecations, registrations, renderStubs } from "./render/shared/stubs.js";
import { renderValidation } from "./render/shared/validation.js";
import { deleteStale, manifestName, renderManifest } from "./scaffold/manifest.js";
import { projectNames } from "./scaffold/names.js";
import { generatedProject, scaffoldFiles } from "./scaffold/projects.js";
import { checkReferences } from "./scaffold/references.js";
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
  const services = renderServices(context.program, model, names, options);
  const files = [
    {
      path: "Serialization/Converters.cs",
      content: renderConverters(options.rootNamespace),
    },
    { path: "Serialization/JsonSetup.cs", content: renderJsonSetup(options.rootNamespace) },
    { path: "Validation/Attributes.cs", content: renderValidation(options.rootNamespace) },
    ...renderModels(context.program, model, names, options),
    ...services.files,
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
  // Controllers are not generated yet, so their routes are not mapped.
  const routing = options.style === "minimal" ? planRoutes(context.program, model) : undefined;
  const selector = (routing?.conditions.size ?? 0) > 0;
  // A route that cannot be mapped leaves nothing to render.
  if (context.program.hasError()) {
    return;
  }
  if (routing) {
    const bind = bindingWriter(context.program, model, options.rootNamespace, services.typeOf);
    const contracts = new Map(services.contracts.map((found) => [found.service, found]));
    files.push(
      ...renderEndpoints(options.rootNamespace, names.services, routing, (service, index) => {
        const { operation, parameters } = contracts.get(service)!.operations[index];
        const contract = `global::${service.namespace}.${service.name}`;
        return bind(operation, contract, parameters);
      }),
    );
    if (names.services.length > 0) {
      files.push({
        path: "Requests/Parameters.cs",
        content: renderParameters(options.rootNamespace),
      });
    }
    if (context.program.hasError()) {
      return;
    }
  }
  if (selector) {
    files.push({
      path: "Routing/RequestSelector.cs",
      content: renderRequestSelector(options.rootNamespace),
    });
  }
  files.push({
    path: `${projects.api}ApiExtensions.cs`,
    content: renderApiSetup(
      options.rootNamespace,
      projects.api,
      registrations(names, projects.host, options.scaffoldHost),
      {
        calls: routing
          ? names.services.map(
              ({ namespace, endpoints }) =>
                `global::${namespace}.${endpoints.name}.${endpoints.map}`,
            )
          : [],
        selector,
      },
    ),
  });
  // Nothing is written when the spec holds something that cannot be generated.
  if (context.program.hasError()) {
    return;
  }
  const project = generatedProject(projects);
  const folder = resolvePath(context.emitterOutputDir, projects.generated);
  const generated = [
    { ...project, path: project.path.slice(projects.generated.length + 1) },
    ...files,
  ];
  const paths = generated.map((file) => file.path);
  // Deleted first, so that a file renamed only in letter case is not deleted after it is written.
  await deleteStale(context.program, folder, paths);
  // The manifest comes before the files, so that an interrupted compile leaves none unlisted.
  generated.unshift({ path: manifestName, content: renderManifest(paths) });
  for (const file of generated) {
    await emitFile(context.program, {
      path: resolvePath(folder, file.path),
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
  await checkReferences(context.program, host, projects, reference, options.scaffoldTests);
  const stubs = renderStubs(model, names, services.contracts, services.typeOf, {
    host: projects.host,
    mocks: options.mocks,
  });
  for (const file of [
    ...scaffoldFiles(
      projects,
      options.rootNamespace,
      reference,
      options.scaffoldTests,
      registrations(names, projects.host),
      hasDeprecations(model),
    ),
    ...stubs,
  ]) {
    await writeOnce(context.program, resolvePath(host, file.path), file.content);
  }
}
