// Operations the spec declares where no server is generated for them.
import {
  getLocationContext,
  isTemplateDeclaration,
  listServices,
  type Interface,
  type Namespace,
  type Operation,
  type Program,
} from "@typespec/compiler";
import { reportDiagnostic } from "../lib.js";

/**
 * Warns of each operation written outside every service, which would otherwise be left out without
 * a word. One that a served operation is copied from, with `is` or `extends`, is there to be reused.
 * Without a `@service`, the whole spec is served, so nothing is outside.
 */
export function reportOutsideOperations(program: Program): void {
  const services = new Set(listServices(program).map((service) => service.type));
  if (services.size === 0) return;

  const reused = new Set<Operation>();
  const outside: Operation[] = [];
  /** `extends` does not say which operation each copy came from, only which interfaces. */
  function reuse({ sourceInterfaces }: Interface): void {
    for (const source of sourceInterfaces) {
      for (const operation of source.operations.values()) reused.add(operation);
      reuse(source);
    }
  }
  function walk(namespace: Namespace, served: boolean): void {
    served ||= services.has(namespace);
    const interfaces = [...namespace.interfaces.values()].filter(
      (found) => !isTemplateDeclaration(found),
    );
    if (served) interfaces.forEach(reuse);
    const operations = [namespace, ...interfaces].flatMap((owner) => [
      ...owner.operations.values(),
    ]);
    for (const operation of operations) {
      if (served) {
        for (let from = operation.sourceOperation; from; from = from.sourceOperation) {
          reused.add(from);
        }
      } else if (
        !isTemplateDeclaration(operation) &&
        getLocationContext(program, operation).type === "project"
      ) {
        outside.push(operation);
      }
    }
    for (const nested of namespace.namespaces.values()) walk(nested, served);
  }
  walk(program.getGlobalNamespaceType(), false);

  for (const operation of outside) {
    if (reused.has(operation)) continue;
    reportDiagnostic(program, {
      code: "operation-outside-service",
      format: { name: operation.name },
      target: operation,
    });
  }
}
