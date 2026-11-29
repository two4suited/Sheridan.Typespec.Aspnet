import "../dist/src/index.js";

using TypeSpec.Reflection;

namespace AspNet;

/**
 * Requires the caller to have one of these roles. Requirements add up: a caller must meet
 * every one declared on the operation, its interface and its namespaces.
 *
 * @param roles Any one of these is enough.
 *
 * @example
 * ```typespec
 * @requiresRole("admin", "editor")
 * op remove(@path id: string): void;
 * ```
 */
extern dec requiresRole(target: Namespace | Interface | Operation, ...roles: valueof string[]);

/**
 * Requires the caller to meet one of these named ASP.NET Core authorization policies.
 *
 * @param policies Any one of these is enough.
 */
extern dec requiresPolicy(target: Namespace | Interface | Operation, ...policies: valueof string[]);

/**
 * Requires the caller to have a claim of this type.
 *
 * @param type The claim type.
 * @param values Any one of these values is enough. With none, any value is.
 */
extern dec requiresClaim(
  target: Namespace | Interface | Operation,
  type: valueof string,
  ...values: valueof string[]
);

/**
 * Requires the caller's token to have one of these scopes, beside any that `@useAuth` lists.
 *
 * @param scopes Any one of these is enough.
 */
extern dec requiresScope(target: Namespace | Interface | Operation, ...scopes: valueof string[]);

/**
 * Sets the largest request body an operation takes, in place of the server's limit, which is
 * about 28 MiB in Kestrel. A larger body is answered with 413.
 *
 * @param bytes The limit in bytes.
 */
extern dec maxRequestBodySize(target: Operation, bytes: valueof int64);
