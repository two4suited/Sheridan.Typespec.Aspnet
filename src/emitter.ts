import {
  emitFile,
  getRelativePathFromDirectory,
  resolvePath,
  type EmitContext,
} from "@typespec/compiler";
import type { AspNetEmitterOptions } from "./lib.js";
import { collectModel } from "./model/collect.js";
import { assignNames } from "./naming/names.js";
import type { ServiceName } from "./naming/services.js";
import {
  renderActionBinding,
  renderActionResults,
  renderControllers,
} from "./render/controllers/controllers.js";
import { actionResultWriter, responseAttributes } from "./render/controllers/results.js";
import { reportDiagnostic } from "./lib.js";
import { resolveOptions } from "./options.js";
import { renderEndpoints } from "./render/minimal/endpoints.js";
import { resultWriter } from "./render/minimal/results.js";
import { renderApiSetup } from "./render/shared/api-setup.js";
import {
  renderAuthentication,
  renderValidators,
  renderValidatorStubs,
  schemesOf,
  separatesValidators,
  unsupportedAuthentication,
  validatorRegistrations,
} from "./render/shared/authentication.js";
import { bindingWriter } from "./render/shared/binding.js";
import { bodyShapes } from "./render/shared/body-formats.js";
import { renderConverters } from "./render/shared/converters.js";
import { crossSiteProtected, renderCrossSite } from "./render/shared/cross-site.js";
import { documentSchemes } from "./render/shared/document-schemes.js";
import { renderFileContent, renderFiles } from "./render/shared/files.js";
import { headerWriter } from "./render/shared/headers.js";
import { renderJsonContext, renderModelsKept } from "./render/shared/json-context.js";
import { renderJsonSetup } from "./render/shared/json-setup.js";
import { renderModels } from "./render/shared/models.js";
import { documentationWriter, documentName } from "./render/shared/documentation.js";
import { renderOpenApi } from "./render/shared/openapi.js";
import { documentedApis } from "./render/shared/document-info.js";
import { documentUnions } from "./render/shared/document-unions.js";
import { renderPageLinks } from "./render/shared/paging.js";
import { recursiveUnions } from "./render/shared/recursion.js";
import { holdsMultipart, holdsPartFiles, renderMultipartParts } from "./render/shared/multipart.js";
import { holdsStreams, renderStreams } from "./render/shared/streams.js";
import { renderParameters, renderResponses } from "./render/shared/parameters.js";
import { renderHttpRequestContext, renderRequestContext } from "./render/shared/request-context.js";
import { accessOf, isReserved, policiesOf, renderPolicies } from "./render/shared/policies.js";
import { offeredSignIns, renderSignIn } from "./render/shared/sign-in.js";
import { offeredTypes } from "./render/shared/responses.js";
import { renderRequestSelector } from "./render/shared/request-selector.js";
import { planRoutes } from "./render/shared/routes.js";
import { renderServices } from "./render/shared/services.js";
import { hasDeprecations, registrations, renderStubs } from "./render/shared/stubs.js";
import { renderRequestChecks } from "./render/shared/request-checks.js";
import { renderValidation } from "./render/shared/validation.js";
import { checkOverwrites, deleteStale, manifestName, renderManifest } from "./scaffold/manifest.js";
import { generatedDir, hostNamespaces, projectNames } from "./scaffold/names.js";
import { generatedProject, scaffoldFiles, newHostFiles } from "./scaffold/projects.js";
import { checkReferences, checkSettings } from "./scaffold/references.js";
import { writeOnce, listed } from "./scaffold/write.js";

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
  const paged = model.services.some(({ groups }) =>
    groups.some((group) => group.operations.some((operation) => operation.paged)),
  );
  const holdsFiles =
    holdsPartFiles(model) ||
    model.services.some(({ groups }) =>
      groups.some((group) =>
        group.operations.some(
          ({ body, responses }) =>
            body?.kind === "file" ||
            responses.some(({ contents }) => contents.some((c) => c.body?.kind === "file")),
        ),
      ),
    );
  const names = assignNames(
    context.program,
    model,
    options.rootNamespace,
    [
      `${projects.api}ApiExtensions`,
      ...(paged ? ["PageLinks"] : []),
      ...(holdsFiles ? ["FileContent"] : []),
    ],
    options.style,
    options.serviceStyle,
    options.scaffoldHost ? (folders) => hostNamespaces(projects, folders) : undefined,
  );
  const services = renderServices(context.program, model, names, options);
  const declared = renderModels(context.program, model, names, options);
  const jsonContext = options.aot
    ? renderJsonContext(model, names, services.typeOf, options)
    : undefined;
  const files = [
    {
      path: "Serialization/Converters.cs",
      content: renderConverters(options.rootNamespace),
    },
    {
      path: "Serialization/JsonSetup.cs",
      content: renderJsonSetup(options.rootNamespace, jsonContext !== undefined),
    },
    {
      path: "Validation/Attributes.cs",
      content: renderValidation(options.rootNamespace, options.aot),
    },
    ...declared,
    ...services.files,
  ];
  if (options.aot) {
    files.push({
      path: "Validation/ModelsKept.cs",
      content: renderModelsKept(model, names, options),
    });
  }
  if (jsonContext) {
    files.push({ path: "Serialization/GeneratedJsonContext.cs", content: jsonContext });
  }
  if (names.services.length > 0) {
    files.push(
      { path: "IRequestContext.cs", content: renderRequestContext(options.rootNamespace) },
      {
        path: "Requests/HttpRequestContext.cs",
        content: renderHttpRequestContext(options.rootNamespace),
      },
    );
  }
  if (holdsMultipart(model)) {
    files.push({
      path: "Requests/MultipartParts.cs",
      content: renderMultipartParts(options.rootNamespace, holdsFiles),
    });
  }
  if (holdsStreams(model)) {
    files.push({
      path: "Streams/Streams.cs",
      content: renderStreams(options.rootNamespace, options.style === "controllers"),
    });
  }
  if (paged) {
    files.push({ path: "PageLinks.cs", content: renderPageLinks(options.rootNamespace) });
  }
  const controllers = options.style === "controllers";
  if (holdsFiles) {
    files.push(
      { path: "FileContent.cs", content: renderFileContent(options.rootNamespace) },
      { path: "Responses/Files.cs", content: renderFiles(options.rootNamespace, controllers) },
    );
  }
  const routing = planRoutes(context.program, model);
  const openapi = options.openapi;
  const selector = routing.conditions.size > 0;
  // A route that cannot be mapped leaves nothing to render.
  if (context.program.hasError()) {
    return;
  }
  const shapes = bodyShapes(context.program, model, options.rootNamespace);
  const bind = bindingWriter(
    context.program,
    model,
    options.rootNamespace,
    names,
    services.typeOf,
    shapes,
    controllers,
  );
  const contracts = new Map(services.contracts.map((found) => [found.service, found]));
  const headers = headerWriter(model, options.rootNamespace, (kind, header) =>
    reportDiagnostic(context.program, {
      code: "unsupported-type",
      format: { kind },
      target: header.source,
    }),
  );
  /** Set when an operation has values that ASP.NET Core does not bind to check. */
  let handChecks = false;
  const read = (service: ServiceName, index: number) => {
    const found = contracts.get(service)!.operations[index];
    const contract = `global::${service.namespace}.${service.name}`;
    // Headers are set, files held until the request ends, and a content type chosen by what the
    // request accepts, through its context.
    const writes = found.cases.some(
      (c) =>
        c.found.content.headers.length > 0 ||
        c.found.content.body?.kind === "file" ||
        (c.found.content.body ? offeredTypes(c.found.content.body).length : 0) > 1,
    );
    const binding = bind(found.operation, contract, found.parameters, writes);
    handChecks ||= binding.handChecks.length > 0;
    return { found, binding };
  };
  const serviceGroups = new Set(
    model.services.flatMap(({ namespace, groups }) =>
      groups.filter(
        (group) =>
          group.kind === "namespace" &&
          [...group.namespace, group.name].join(".") === namespace.join("."),
      ),
    ),
  );
  const describe = documentationWriter(
    model,
    options.rootNamespace,
    services.typeOf,
    openapi,
    controllers,
  );
  /** What is said of an operation, whichever style serves it. */
  const documentationOf = (
    service: ServiceName,
    found: Parameters<typeof describe>[1],
    binding: Parameters<typeof describe>[2],
    // As @typespec/openapi3 does, an operation of the service namespace is named alone.
  ) =>
    describe(
      serviceGroups.has(service.group) ? "" : service.group.name,
      found,
      binding,
      (routing.conditions.get(found.operation.operation)?.accepted.length ?? 0) > 0,
    );
  const policies = names.services.length > 0 ? policiesOf(model) : [];
  const policyOf = accessOf(policies);
  const offers = names.services.length > 0 ? offeredSignIns(model) : [];
  /** What an operation that anyone may call, but a caller can sign in to, is known by. */
  const offerOf = new Map(offers.map(({ operation, name }) => [operation, name]));
  const protectedOperations = crossSiteProtected(model);
  const crossSite = names.services.some(({ operations }) =>
    operations.some(({ operation }) => protectedOperations.has(operation)),
  );
  if (controllers) {
    const respond = actionResultWriter(
      context.program,
      model,
      options.rootNamespace,
      headers,
      shapes,
    );
    files.push(
      ...renderControllers(options.rootNamespace, names.services, routing, (service, index) => {
        const { found, binding } = read(service, index);
        return {
          binding,
          arms: respond(found, binding.found, binding.context, service.namespace),
          responses: responseAttributes(model, options.rootNamespace, found),
          policy: policyOf(found.operation.operation),
          offer: offerOf.get(found.operation.operation),
          crossSite: protectedOperations.get(found.operation.operation),
          documentation: documentationOf(service, found, binding),
        };
      }),
    );
  } else {
    const respond = resultWriter(
      context.program,
      model,
      options.rootNamespace,
      headers,
      shapes,
      options.aot,
    );
    files.push(
      ...renderEndpoints(
        options.rootNamespace,
        `${projects.api}ApiExtensions`,
        names.services,
        routing,
        (service, index) => {
          const { found, binding } = read(service, index);
          return {
            binding,
            result: respond(found, binding.found, binding.context, service.namespace),
            documentation: documentationOf(service, found, binding),
            policy: policyOf(found.operation.operation),
            offer: offerOf.get(found.operation.operation),
            crossSite: protectedOperations.get(found.operation.operation),
          };
        },
      ),
    );
  }
  const formats = shapes.render(controllers);
  if (formats) files.push({ path: "Requests/BodyFormats.cs", content: formats });
  if (crossSite) {
    files.push({
      path: "Requests/CrossSiteRequests.cs",
      content: renderCrossSite(options.rootNamespace, controllers),
    });
  }
  if (names.services.length > 0) {
    files.push(
      { path: "Requests/Parameters.cs", content: renderParameters(options.rootNamespace) },
      {
        path: "Responses/Results.cs",
        content: renderResponses(options.rootNamespace, options.aot),
      },
    );
    if (handChecks) {
      files.push({
        path: "Requests/RequestChecks.cs",
        content: renderRequestChecks(options.rootNamespace, controllers),
      });
    }
    if (controllers) {
      files.push(
        {
          path: "Responses/ActionResults.cs",
          content: renderActionResults(options.rootNamespace),
        },
        {
          path: "Requests/ActionBinding.cs",
          content: renderActionBinding(options.rootNamespace, handChecks, holdsMultipart(model)),
        },
      );
    }
  }
  if (openapi && names.services.length > 0) {
    // Each version declares its own copy, so a union is reported once.
    for (const source of new Set(recursiveUnions(model).map(({ source }) => source))) {
      reportDiagnostic(context.program, { code: "recursive-union", target: source });
    }
    const documented = documentSchemes(model);
    for (const scheme of documented.conflicts) {
      reportDiagnostic(context.program, {
        code: "scheme-documented-once",
        format: { scheme: scheme.id },
        target: scheme.source,
      });
    }
    files.push({
      path: "Documentation/OpenApi.cs",
      content: renderOpenApi(
        options.rootNamespace,
        controllers,
        [
          ...new Set(
            model.services
              .flatMap(({ groups }) => groups.flatMap((group) => group.operations))
              .flatMap(({ version }) => (version ? [documentName(version.value)] : [])),
          ),
        ],
        documented.documents,
        documentUnions(
          declared.flatMap(({ union }) => union ?? []),
          [...names.types].map(([id, { name }]) => {
            const version = model.types.get(id)?.version;
            return { name, ...(version && { version: version.name }) };
          }),
        ),
        model.services.some(({ groups }) =>
          groups.some((group) =>
            group.operations.some((operation) =>
              operation.parameters.some(
                (input) =>
                  input.in === "path" && (input.style === "label" || input.style === "matrix"),
              ),
            ),
          ),
        ),
        documentedApis(model),
        declared.flatMap(({ title }) => title ?? []),
      ),
    });
  }
  if (context.program.hasError()) {
    return;
  }
  if (selector) {
    files.push({
      path: "Routing/RequestSelector.cs",
      content: renderRequestSelector(options.rootNamespace, controllers),
    });
  }
  // Schemes only matter where there are operations to protect.
  const schemes =
    names.services.length > 0
      ? schemesOf(model)
      : { bearer: [], validated: [], separable: [], clashes: [] };
  const authentication = schemes.bearer.length + schemes.validated.length > 0;
  for (const { operation, scheme } of unsupportedAuthentication(model)) {
    reportDiagnostic(context.program, {
      code: "unsupported-authentication",
      messageId: scheme === undefined ? "default" : "name",
      format: { scheme: scheme ?? "" },
      target: operation.source,
    });
  }
  for (const { scheme, other, differ, source } of schemes.clashes) {
    reportDiagnostic(context.program, {
      code: "duplicate-scheme",
      messageId: differ ? "differ" : "default",
      format: { scheme, other },
      target: source,
    });
  }
  if (context.program.hasError()) {
    return;
  }
  if (authentication) {
    files.push({
      path: "Authentication/AuthenticationSetup.cs",
      content: renderAuthentication(options.rootNamespace, schemes),
    });
  }
  if (schemes.validated.length > 0) {
    files.push({
      path: "Authentication/Validators.cs",
      content: renderValidators(options.rootNamespace, schemes.validated),
    });
  }
  for (const { operation } of policies) {
    for (const requirement of operation.requirements) {
      for (const name of requirement.kind === "policy" ? requirement.values : []) {
        // It would be met by a generated policy in place of one of the host, or by itself.
        if (isReserved(name)) {
          reportDiagnostic(context.program, {
            code: "reserved-policy",
            format: { name },
            target: operation.source,
          });
        }
      }
    }
  }
  if (context.program.hasError()) {
    return;
  }
  if (policies.length + offers.length > 0) {
    files.push({
      path: "Authorization/SignIn.cs",
      content: renderSignIn(options.rootNamespace, offers, schemes.separable, controllers),
    });
  }
  if (policies.length > 0) {
    files.push({
      path: "Authorization/Policies.cs",
      content: renderPolicies(
        options.rootNamespace,
        policies,
        [...schemes.bearer, ...schemes.validated.map(({ id }) => id)],
        schemes.separable,
      ),
    });
  }
  /** The word for what the host registers, in the messages and comments that name them. */
  const registered =
    options.serviceStyle !== "handlers"
      ? "service"
      : schemes.validated.length > 0
        ? "handler and validator"
        : "handler";
  /** What the host registers: its services, and what judges credentials. */
  const required = (scaffolded: boolean) => [
    ...registrations(names, projects.host, scaffolded),
    ...validatorRegistrations(schemes, options.rootNamespace, projects.host, scaffolded),
  ];
  files.push({
    path: `${projects.api}ApiExtensions.cs`,
    content: renderApiSetup(options.rootNamespace, projects.api, required(options.scaffoldHost), {
      calls: controllers
        ? []
        : names.services.map(
            ({ namespace, endpoints }) => `global::${namespace}.${endpoints.name}.${endpoints.map}`,
          ),
      selector,
      controllers: controllers && names.services.length > 0,
      checks: names.services.length > 0,
      handChecks: handChecks && !controllers,
      openapi: openapi && names.services.length > 0,
      authentication,
      noun: options.serviceStyle === "handlers" ? registered : undefined,
      configuration: schemes.bearer.length > 0 || separatesValidators(schemes),
      separable: schemes.separable,
      authorization: policies.length > 0,
      aot: options.aot,
      crossSite,
    }),
  });
  // Nothing is written when the spec holds something that cannot be generated.
  if (context.program.hasError()) {
    return;
  }
  const project = generatedProject(projects, openapi, schemes.bearer.length > 0, options.aot);
  const folder = generatedDir(context.emitterOutputDir, projects, options.generatedFolder);
  const generated = options.generatedProject ? [project, ...files] : [...files];
  const paths = generated.map((file) => file.path);
  // Checked before anything changes: the folder may hold files of the developer.
  if (!(await checkOverwrites(context.program, folder, paths))) {
    return;
  }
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
    resolvePath(root, folder, project.path),
    false,
  );
  await checkReferences(context.program, host, projects, reference, options.scaffoldTests);
  await checkSettings(context.program, host, projects, schemes.bearer);
  const stubs = renderStubs(model, names, services.contracts, services.typeOf, {
    host: projects.host,
    mocks: options.mocks,
    rootNamespace: options.rootNamespace,
  });
  // Not the project file alone: deleting it, to have it written again, leaves an existing host.
  const present = await Promise.all(
    [`${projects.host}.csproj`, "Program.cs"].map((file) =>
      listed(context.program, resolvePath(host, projects.host, file)),
    ),
  );
  const newHost = !present.includes(true);
  for (const file of [
    ...(newHost ? newHostFiles(projects) : []),
    ...scaffoldFiles(
      projects,
      options.rootNamespace,
      reference,
      options.scaffoldTests,
      required(true),
      hasDeprecations(model),
      schemes.bearer,
      options.aot,
      registered,
    ),
    ...stubs,
    ...renderValidatorStubs(schemes.validated, options.rootNamespace, projects.host),
  ]) {
    await writeOnce(context.program, resolvePath(host, file.path), file.content);
  }
}
