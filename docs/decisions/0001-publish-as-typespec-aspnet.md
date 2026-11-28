---
status: superseded by 0060
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Publish the emitter as `typespec-aspnet`

## Context and Problem Statement

The emitter needs an npm package name before the package is scaffolded (#2). Users type this name in `package.json`, `tspconfig.yaml` and `import` statements. Which name should it have?

## Decision Drivers

* Says what the emitter targets
* Covers both output styles, Minimal API and controllers
* Appears to be free on npm

## Considered Options

* `typespec-aspnet`
* `typespec-csharp-server`
* `@two4suited/typespec-aspnet`

## Decision Outcome

Chosen option: "`typespec-aspnet`", because it is short, names the target framework and does not favor either output style.

Releases are GitHub releases only for now, so nothing is published to npm yet.

### Consequences

* Good, because the same name works for the `import` statement and the emitter setting.
* Bad, because an unscoped name is not reserved until a first npm publish, and npm can refuse a name that is too similar to an existing one.

### Confirmation

On 2026-11-27, `https://registry.npmjs.org/typespec-aspnet` returned 404, so no package had that name. Check again before any npm publish.

## Pros and Cons of the Options

### `typespec-aspnet`

* Good, because it is short and names the target.
* Good, because it returned 404 on the npm registry.
* Bad, because it does not say "server" or "C#".

### `typespec-csharp-server`

* Good, because it states language and role, close to Microsoft's `http-server-csharp`.
* Good, because it returned 404 on the npm registry.
* Bad, because the similar name could be confused with Microsoft's package.

### `@two4suited/typespec-aspnet`

* Good, because a scope prevents clashes with other publishers.
* Bad, because it requires owning that npm scope, and its availability was not checked.
* Bad, because it is longer and ties the package to one account.
