import {
  getExamples,
  getOpExamples,
  type Operation,
  type Program,
  type Value,
} from "@typespec/compiler";
import type { Sample } from "./types.js";

type Target = Parameters<typeof getExamples>[1];

/** The first `@example` of a declaration or property. */
export function exampleOf(program: Program, target: Target): { example?: Sample } {
  const [found] = getExamples(program, target);
  const example = found && sampleOf(found.value);
  return example ? { example } : {};
}

/** What the first `@opExample` with a return value returns. */
export function operationExample(program: Program, operation: Operation): { example?: Sample } {
  const value = getOpExamples(program, operation).find((found) => found.returnType)?.returnType;
  const example = value && sampleOf(value);
  return example ? { example } : {};
}

/** Undefined for a value only known at run time, such as `utcDateTime.now()`. */
function sampleOf(value: Value): Sample | undefined {
  switch (value.valueKind) {
    case "StringValue":
      return { kind: "string", value: value.value };
    case "NumericValue":
      return { kind: "number", text: value.value.toString() };
    case "BooleanValue":
      return { kind: "boolean", value: value.value };
    case "NullValue":
      return { kind: "null" };
    case "EnumValue":
      return { kind: "member", name: value.value.name };
    case "ArrayValue": {
      const items = value.values.map(sampleOf);
      return items.every((item) => item !== undefined) ? { kind: "array", items } : undefined;
    }
    case "ObjectValue": {
      const properties = [...value.properties.values()].flatMap(
        ({ name, value }): [string, Sample][] => {
          const sample = sampleOf(value);
          return sample ? [[name, sample]] : [];
        },
      );
      return { kind: "object", properties };
    }
    case "ScalarValue": {
      // A constructor such as `utcDateTime.fromISO("...")` holds its value as text.
      const [argument, ...rest] = value.value.args;
      return argument && rest.length === 0 ? sampleOf(argument) : undefined;
    }
    default:
      return undefined;
  }
}
