---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Rename the project to Sheridan.Typespec.Aspnet

## Context and Problem Statement

It replaces [0001](0001-publish-as-typespec-aspnet.md). The project was named `typespec-aspnet`, in a repository named `openapi.gen.serverside`. The owner renamed it `Sheridan.Typespec.Aspnet`. Which names do its parts take? npm does not allow capitals, and TypeSpec rejects a dot in an emitter name in `tspconfig.yaml`.

## Considered Options

* `sheridan-typespec-aspnet` for the package, the new name elsewhere
* `sheridan.typespec.aspnet`
* `@sheridan/typespec-aspnet`

## Decision Outcome

Chosen option: "`sheridan-typespec-aspnet` for the package, the new name elsewhere", because it is the closest name that works.

### Consequences

* Neutral, because the project, the repository, the generated notice and any NuGet package are `Sheridan.Typespec.Aspnet`.
* Neutral, because the manifest will be `.sheridan-typespec-aspnet-manifest.json`.
* Bad, because users must change their configuration and `import` statements.
* Neutral, because [0017](0017-keep-the-emitter-package-at-the-repository-root.md) still holds, with the new name in `package.json`, and the `AspNet` decorator namespace ([0002](0002-use-aspnet-decorator-namespace.md)) is unchanged.
* Neutral, because earlier decision records and release notes keep the old names.

### Confirmation

`npm run check` compiles with the new name, and `test/options.test.ts` checks the new diagnostic codes and output folder. Added by [issue 96](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/96).

## Pros and Cons of the Options

### `sheridan-typespec-aspnet` for the package, the new name elsewhere

* Good, because it works in `tspconfig.yaml` and on the command line.
* Neutral, because the package is spelled differently from the project.

### `sheridan.typespec.aspnet`

* Good, because it matches the project name.
* Bad, because TypeSpec rejects it (`config-invalid-name`), so no option can be set.

### `@sheridan/typespec-aspnet`

* Good, because it is a scoped name.
* Bad, because publishing it later needs the npm scope.

## More Information

The owner chose the name, the repository rename and the package spelling on 2026-11-28. The dotted spelling was chosen first and dropped when it was tried. GitHub redirects the old repository address unless a new repository takes that name.
