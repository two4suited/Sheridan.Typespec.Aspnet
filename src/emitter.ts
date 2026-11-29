import {
  emitFile,
  getRelativePathFromDirectory,
  resolvePath,
  type EmitContext,
} from "@typespec/compiler";
import type { AspNetEmitterOptions } from "./lib.js";
import { collectModel } from "./model/collect.js";
import { assignNames } from "./naming/names.js";
import { reportDiagnostic } from "./lib.js";
import { resolveOptions } from "./options.js";
import { documentationWriter } from "./render/minimal/documentation.js";
import { renderEndpoints } from "./render/minimal/endpoints.js";
import { resultWriter } from "./render/minimal/results.js";
import { renderApiSetup } from "./render/shared/api-setup.js";
import { bindingWriter } from "./render/shared/binding.js";
import { bodyShapes } from "./render/shared/body-formats.js";
import { renderConverters } from "./render/shared/converters.js";
import { headerWriter } from "./render/shared/headers.js";
import { renderJsonSetup } from "./render/shared/json-setup.js";
import { renderModels } from "./render/shared/models.js";
import { renderOpenApi } from "./render/shared/openapi.js";
import { renderParameters, renderResponses } from "./render/shared/parameters.js";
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
    const shapes = bodyShapes(context.program, model, options.rootNamespace);
    const bind = bindingWriter(
      context.program,
      model,
      options.rootNamespace,
      services.typeOf,
      shapes,
    );
    const contracts = new Map(services.contracts.map((found) => [found.service, found]));
    const headers = headerWriter(model, options.rootNamespace, (kind, header) =>
      reportDiagnostic(context.program, {
        code: "unsupported-type",
        format: { kind },
        target: header.source,
      }),
    );
    const root = new Set(
      model.services.flatMap(({ namespace, groups }) =>
        groups.filter(
          (group) =>
            group.kind === "namespace" &&
            [...group.namespace, group.name].join(".") === namespace.join("."),
        ),
      ),
    );
    const describe = documentationWriter(model, options.rootNamespace, options.openapi);
    const respond = resultWriter(context.program, model, options.rootNamespace, headers);
    files.push(
      ...renderEndpoints(options.rootNamespace, names.services, routing, (service, index) => {
        const found = contracts.get(service)!.operations[index];
        const contract = `global::${service.namespace}.${service.name}`;
        const writes = found.cases.some((c) => c.found.content.headers.length > 0);
        const binding = bind(found.operation, contract, found.parameters, writes);
        const contextName = binding.parameters.find((p) => p.source === "context")?.name;
        return {
          binding,
          result: respond(found, binding.found, contextName ?? "", service.namespace),
          // As @typespec/openapi3 does, an operation of the service namespace is named alone.
          describe: (endpoint) =>
            describe(root.has(service.group) ? "" : service.group.name, found, binding, endpoint),
        };
      }),
    );
    const formats = shapes.render();
    if (formats) files.push({ path: "Requests/BodyFormats.cs", content: formats });
    if (names.services.length > 0) {
      files.push(
        { path: "Requests/Parameters.cs", content: renderParameters(options.rootNamespace) },
        { path: "Responses/Results.cs", content: renderResponses(options.rootNamespace) },
      );
    }
    if (options.openapi && names.services.length > 0) {
      files.push({
        path: "Documentation/OpenApi.cs",
        content: renderOpenApi(options.rootNamespace),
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
        validate: routing !== undefined && names.services.length > 0,
        openapi: options.openapi && routing !== undefined && names.services.length > 0,
      },
    ),
  });
  // Nothing is written when the spec holds something that cannot be generated.
  if (context.program.hasError()) {
    return;
  }
  const project = generatedProject(projects, routing !== undefined && options.openapi);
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
