import { createTypeSpecLibrary, type JSONSchemaType } from "@typespec/compiler";

/** Emitter options. None are defined yet. */
export type AspNetEmitterOptions = Record<string, never>;

const optionsSchema: JSONSchemaType<AspNetEmitterOptions> = {
  type: "object",
  additionalProperties: false,
  properties: {},
  required: [],
};

export const $lib = createTypeSpecLibrary({
  name: "typespec-aspnet",
  diagnostics: {},
  state: {},
  emitter: {
    options: optionsSchema,
  },
});

export const { reportDiagnostic, createDiagnostic, stateKeys: StateKeys } = $lib;
