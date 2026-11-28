import { createTypeSpecLibrary, paramMessage, type JSONSchemaType } from "@typespec/compiler";

/** Options as written in tspconfig.yaml or passed with --option. */
export interface AspNetEmitterOptions {
  style?: "minimal" | "controllers";
  "project-name"?: string;
  "root-namespace"?: string;
  "host-output-dir"?: string;
  "scaffold-host"?: boolean;
  "scaffold-tests"?: boolean;
  mocks?: boolean;
  openapi?: boolean;
  "collection-type"?: "array" | "enumerable";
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
    "skip-format": {
      type: "boolean",
      nullable: true,
      description: "Do not format the generated C#. Default: false.",
    },
  },
  required: [],
};

export const $lib = createTypeSpecLibrary({
  name: "typespec-aspnet",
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
    "unsupported-type": {
      severity: "error",
      messages: {
        default: paramMessage`This type cannot be generated: ${"kind"}.`,
      },
    },
    "versioning-unsupported": {
      severity: "error",
      messages: {
        default: "Versioned services cannot be generated yet.",
      },
    },
    "requires-host": {
      severity: "warning",
      messages: {
        default: paramMessage`Option "${"option"}" has no effect because scaffold-host is false.`,
      },
    },
  },
  state: {},
  emitter: {
    options: optionsSchema,
  },
});

export const { reportDiagnostic, createDiagnostic, stateKeys: StateKeys } = $lib;
