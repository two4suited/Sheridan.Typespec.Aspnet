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

/**
 * The camelCase form used for parameters, escaped with `@` when it is a keyword. `await` is one
 * only inside an async method, where generated handlers and many stubs use the name.
 */
export function parameterName(name: string): string {
  // Lower the leading capitals, so "URL" gives "url" and "URLValue" gives "urlValue".
  const camel = pascalCase(name).replace(/^\p{Lu}+(?=\p{Lu}\p{Ll}|\P{L}|$)|^\p{Lu}/u, (start) =>
    start.toLowerCase(),
  );
  return isKeyword(camel) || camel === "await" ? `@${camel}` : camel;
}
