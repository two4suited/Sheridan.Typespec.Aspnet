import { isKeyword } from "../names.js";

/** Joins the words of a name in PascalCase, giving a valid C# identifier. */
export function pascalCase(...parts: string[]): string {
  const joined = parts
    .flatMap((part) => part.split(/[^\p{L}\p{Nl}\p{Nd}\p{Mn}\p{Mc}]+/u))
    .filter(Boolean)
    .map((word) => {
      const [first, ...rest] = word;
      return first.toUpperCase() + rest.join("");
    })
    .join("");
  // An identifier cannot be empty or start with a digit.
  return /^[\p{L}\p{Nl}]/u.test(joined) ? joined : `_${joined}`;
}

/** The camelCase form used for parameters, escaped with `@` when it is a keyword. */
export function parameterName(name: string): string {
  const [first, ...rest] = pascalCase(name);
  const camel = first.toLowerCase() + rest.join("");
  return isKeyword(camel) ? `@${camel}` : camel;
}
