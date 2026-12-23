import {
  createTypeSpecLibrary,
  getSourceLocation,
  paramMessage,
  type JSONSchemaType,
  type Program,
} from "@typespec/compiler";

/** Options as written in tspconfig.yaml or passed with --option. */
export interface AspNetEmitterOptions {
  style?: "minimal" | "controllers";
  "project-name"?: string;
  "root-namespace"?: string;
  "host-output-dir"?: string;
  "scaffold-host"?: boolean;
  "generated-folder"?: boolean;
  "generated-project"?: boolean;
  "scaffold-tests"?: boolean;
  mocks?: boolean;
  openapi?: boolean;
  "collection-type"?: "array" | "enumerable";
  "service-style"?: "service" | "handlers";
  aot?: boolean;
  /** @deprecated Has no effect. To be removed in 2.0. */
  "skip-format"?: boolean;
}

const optionsSchema: JSONSchemaType<AspNetEmitterOptions> = {
  type: "object",
  additionalProperties: false,
  properties: {
    style: {
      type: "string",
      enum: ["minimal", "controllers"],
      nullable: true,
      description: "Server style. Default: minimal.",
    },
    "project-name": {
      type: "string",
      nullable: true,
      description: "Name used for the solution and projects. Default: the service namespace.",
    },
    "root-namespace": {
      type: "string",
      nullable: true,
      description: "Root C# namespace. Default: the project name.",
    },
    "host-output-dir": {
      type: "string",
      format: "absolute-path",
      nullable: true,
      description:
        "Folder for the host project, which is created once. Default: {project-root}/server.",
    },
    "scaffold-host": {
      type: "boolean",
      nullable: true,
      description: "Create the host project when it is missing. Default: true.",
    },
    "generated-folder": {
      type: "boolean",
      nullable: true,
      description:
        "Put the generated files in a {project-name}.Generated folder of the emitter output folder. Default: true.",
    },
    "generated-project": {
      type: "boolean",
      nullable: true,
      description:
        "Write a project file for the generated code. False needs scaffold-host false. Default: true.",
    },
    "scaffold-tests": {
      type: "boolean",
      nullable: true,
      description: "Also create a test project when it is missing. Default: false.",
    },
    mocks: {
      type: "boolean",
      nullable: true,
      description: "New service stubs return sample data. Default: false.",
    },
    openapi: {
      type: "boolean",
      nullable: true,
      description: "Serve an OpenAPI document. Default: true.",
    },
    "collection-type": {
      type: "string",
      enum: ["array", "enumerable"],
      nullable: true,
      description: "C# type used for collections. Default: array.",
    },
    aot: {
      type: "boolean",
      nullable: true,
      description:
        "Generate what Native AOT needs for Minimal API output: a JSON serializer context and the request delegate generator. Default: false.",
    },
    "service-style": {
      type: "string",
      enum: ["service", "handlers"],
      nullable: true,
      description:
        "One interface for each group of operations, or one handler interface for each operation. Default: service.",
    },
    "skip-format": {
      type: "boolean",
      nullable: true,
      description: "Deprecated: has no effect, and is removed in 2.0.",
    },
  },
  required: [],
};

export const $lib = createTypeSpecLibrary({
  name: "sheridan-typespec-aspnet",
  diagnostics: {
    "invalid-name": {
      severity: "error",
      messages: {
        default: paramMessage`Option "${"option"}" must be a C# namespace such as "Acme.Widgets", but is "${"value"}".`,
      },
    },
    "invalid-service-name": {
      severity: "error",
      messages: {
        default: paramMessage`The service namespace "${"value"}" is not a C# namespace. Set the project-name option.`,
      },
    },
    "host-inside-generated": {
      severity: "error",
      messages: {
        default:
          "The host folder cannot be inside the emitter output folder, which holds rebuilt files. Set host-output-dir to another folder.",
      },
    },
    "generated-inside-host": {
      severity: "error",
      messages: {
        default:
          "The emitter output folder cannot be inside the host or test project, which would compile the generated files twice. Set emitter-output-dir or host-output-dir to another folder.",
      },
    },
    "aot-needs-minimal-api": {
      severity: "error",
      messages: {
        default:
          "Native AOT does not support controllers, which MVC finds by reflection. Set style to minimal, or aot to false.",
      },
    },
    "host-needs-project": {
      severity: "error",
      messages: {
        default:
          "The scaffolded host refers to the generated project, which is not written when generated-project is false. Set scaffold-host to false.",
      },
    },
    "file-not-generated": {
      severity: "error",
      messages: {
        default: paramMessage`"${"path"}" is where a file is generated, but what is there was not written by this emitter or cannot be read, so nothing is written or deleted. Move or delete it, or generate into another folder.`,
      },
    },
    "reserved-namespace": {
      severity: "error",
      messages: {
        default:
          'The root namespace cannot start with "Program", the name of the host\'s entry point. Set project-name or root-namespace.',
      },
    },
    "manifest-unreadable": {
      severity: "warning",
      messages: {
        default: paramMessage`The manifest "${"path"}" cannot be read, so no old generated file is deleted. Delete files the spec no longer produces yourself.`,
      },
    },
    "stale-file-kept": {
      severity: "warning",
      messages: {
        default: paramMessage`"${"path"}" is no longer generated, but it was changed, cannot be read or is reached through a link, so it is left. Delete it yourself.`,
      },
    },
    "host-reference-stale": {
      severity: "warning",
      messages: {
        default: paramMessage`"${"path"}" does not refer to the generated project. Its project reference should be "${"expected"}".`,
      },
    },
    "solution-missing-project": {
      severity: "warning",
      messages: {
        default: paramMessage`"${"path"}" does not hold the test project. Add "${"expected"}" to it.`,
      },
    },
    "recursive-union": {
      severity: "error",
      messages: {
        default:
          "This union holds itself, and ASP.NET Core cannot describe it in an OpenAPI document. Set the openapi option to false, or remove the cycle.",
      },
    },
    "scheme-documented-once": {
      severity: "warning",
      messages: {
        default: paramMessage`Services declare the authentication scheme "${"scheme"}" differently, and the served document can describe it only once. It shows the first declaration. Name the schemes apart.`,
      },
    },
    "reserved-policy": {
      severity: "error",
      messages: {
        default: paramMessage`The policy name "${"name"}" starts with "Spec.", which names the generated policies. Call your policy something else.`,
      },
    },
    "unsupported-authentication": {
      severity: "error",
      messages: {
        default:
          "These schemes cannot all be required, as they read the same header, query value or cookie, of which a request has one. Offer them as alternatives, or give an API key another name.",
        name: paramMessage`The HTTP authentication scheme "${"scheme"}" is not a valid scheme name. A name is made of letters, digits and the characters ! # $ % & ' * + - . ^ _ \` | ~, with no spaces. Name a scheme that way, or use another.`,
      },
    },
    "duplicate-scheme": {
      severity: "error",
      messages: {
        default: paramMessage`The authentication schemes "${"other"}" and "${"scheme"}" have names too alike to tell apart. Declare each as a model with its own name, differing by more than case and punctuation.`,
        differ: paramMessage`Two authentication schemes are named "${"scheme"}" but differ. Declare each as a model with its own name.`,
      },
    },
    "host-authentication-missing": {
      severity: "warning",
      messages: {
        default: paramMessage`"${"path"}" does not configure the scheme "${"scheme"}". Add "Authentication": { "Schemes": { "${"scheme"}": { "Authority": "…", "ValidAudiences": ["…"] } } }, or configure it another way, or the host will not start.`,
      },
    },
    "unsupported-type": {
      severity: "error",
      messages: {
        default: paramMessage`This type cannot be generated: ${"kind"}.`,
      },
    },
    "operation-outside-service": {
      severity: "warning",
      messages: {
        default: paramMessage`"${"name"}" is declared outside every service, so no server is generated for it. Move it into the service namespace, or ignore this if it is not meant to be served.`,
      },
    },
    "unsupported-route": {
      severity: "error",
      messages: {
        default: paramMessage`This route cannot be generated: ${"reason"}.`,
      },
    },
    "server-path-ignored": {
      severity: "warning",
      messages: {
        default: paramMessage`Routes start at "/", as the servers do not share one fixed path: ${"paths"}. Give every @server the same path without parameters, or add the path in your host.`,
      },
    },
    "ambiguous-route": {
      severity: "error",
      messages: {
        default: paramMessage`A request cannot tell "${"operation"}" from "${"other"}", which has the same verb and route. Give each a different Content-Type on a required body, or a different fixed value of the same required query parameter or header.`,
      },
    },
    "versioning-unavailable": {
      severity: "error",
      messages: {
        default: "Install @typespec/versioning to generate a versioned service.",
      },
    },
    "project-name-required": {
      severity: "error",
      messages: {
        default: "The spec declares several services. Set the project-name option to name them.",
      },
    },
    "default-project-name": {
      severity: "warning",
      messages: {
        default:
          'The spec declares no service namespace, so the project is named "ServiceProject". Set the project-name option to choose another.',
      },
    },
    "name-collision": {
      severity: "warning",
      messages: {
        default: paramMessage`The C# name "${"name"}" is already used, so "${"used"}" is used instead. Rename one in the spec or use @friendlyName.`,
        // Of a name that `@friendlyName` does not choose.
        rename: paramMessage`The C# name "${"name"}" is already used, so "${"used"}" is used instead. Rename one in the spec.`,
      },
    },
    "name-too-long": {
      severity: "warning",
      messages: {
        default: paramMessage`A C# name is too long for a file name, so "${"used"}" is used. Use @friendlyName to choose one.`,
      },
    },
    "unsupported-encoding": {
      severity: "error",
      messages: {
        default: paramMessage`This encoding cannot be generated: ${"what"}.`,
      },
    },
    "body-encoding-not-applied": {
      severity: "warning",
      messages: {
        default: paramMessage`The encoding "${"what"}" of this body cannot be generated, so its values are sent as if it were not there.`,
      },
    },
    "default-not-applied": {
      severity: "warning",
      messages: {
        default: paramMessage`The default value of "${"name"}" cannot be written in C# and is left out.`,
      },
    },
    "constraint-not-checked": {
      severity: "warning",
      messages: {
        default: paramMessage`The constraint "${"name"}" cannot be checked here and is left out.`,
      },
    },
    "deprecated-option": {
      severity: "warning",
      messages: {
        default: paramMessage`Option "${"option"}" is deprecated: it has no effect, and is removed in 2.0. Remove it from your settings.`,
      },
    },
    "requires-host": {
      severity: "warning",
      messages: {
        default: paramMessage`Option "${"option"}" has no effect because scaffold-host is false.`,
      },
    },
    "empty-requirement": {
      severity: "error",
      messages: {
        default: paramMessage`@${"decorator"} needs a value that is not empty.`,
        scope: "A scope cannot hold a space, which separates the scopes of a token.",
      },
    },
    "requirement-on-anonymous": {
      severity: "error",
      messages: {
        default:
          "This requirement would be ignored, as NoAuth lets anyone call an operation it covers. Remove it, or declare authentication other than NoAuth. Note that @useAuth on an interface does not reach the interfaces that extend it.",
      },
    },
    "combined-no-auth": {
      severity: "error",
      messages: {
        default:
          "NoAuth cannot be required together with another scheme. Offer it as an alternative, or remove it.",
      },
    },
    "empty-authentication": {
      severity: "error",
      messages: {
        default: "@useAuth names no scheme. Use NoAuth to allow anonymous calls, or name a scheme.",
      },
    },
    "unapplied-authentication": {
      severity: "warning",
      messages: {
        default:
          "Anyone may call this operation, as a namespace says NoAuth, though what it comes from declares authentication, which is not applied. Declare @useAuth on the operation or its interface.",
      },
    },
    "unapplied-requirement": {
      severity: "warning",
      messages: {
        default:
          "This operation is copied with is, which leaves behind a requirement of the interface or namespace around its source, so callers are not held to it. Declare the requirement on this operation, or around it.",
      },
    },
    "unread-anonymous": {
      severity: "error",
      messages: {
        default:
          "TypeSpec takes NoAuth for this operation from the service, which is not around it, so whether anyone may call it is unclear. Declare @useAuth on the operation or its interface.",
      },
    },
    "optional-version-parameter": {
      severity: "error",
      messages: {
        default: paramMessage`"${"name"}" says which version a request is for, so it cannot be optional.`,
      },
    },
    "version-cookie": {
      severity: "error",
      messages: {
        default: paramMessage`"${"name"}" is a cookie typed as the version enum, which cannot choose a version. Send the version in the path, the query or a header.`,
      },
    },
    "negative-body-size": {
      severity: "error",
      messages: {
        default: "A request body limit cannot be below zero.",
      },
    },
    "overload-authorization": {
      severity: "error",
      messages: {
        default:
          "An overload on the same route is one endpoint with its base, so it cannot declare other authentication or requirements. Declare them on the base operation.",
      },
    },
  },
  state: {
    requirements: { description: "The authorization requirements declared on a target." },
    reported: { description: "The authorization faults already reported of a declaration." },
    maxRequestBodySize: { description: "The largest request body an operation takes." },
  },
  emitter: {
    options: optionsSchema,
  },
});

export const { createDiagnostic, stateKeys: StateKeys } = $lib;

const said = new WeakMap<Program, Set<string>>();

/**
 * Reports a diagnostic of the library, once for each place in the spec and wording. A versioned
 * service copies its types and operations for each version, and each copy would repeat it
 * ([ADR 0162](../docs/decisions/0162-report-each-warning-once-for-its-place-in-the-spec.md)).
 */
export const reportDiagnostic: typeof $lib.reportDiagnostic = (program, diagnostic) => {
  const target = (diagnostic as { target?: unknown }).target;
  const location =
    target && typeof target === "object" && ("kind" in target || "entityKind" in target)
      ? getSourceLocation(target as Parameters<typeof getSourceLocation>[0])
      : undefined;
  if (location && !location.isSynthetic) {
    const { code, messageId, format } = diagnostic as {
      code: string;
      messageId?: string;
      format?: Record<string, unknown>;
    };
    const key = JSON.stringify([code, messageId, format, location.file.path, location.pos]);
    const found = said.get(program) ?? new Set<string>();
    said.set(program, found);
    if (found.has(key)) return;
    found.add(key);
  }
  $lib.reportDiagnostic(program, diagnostic);
};
