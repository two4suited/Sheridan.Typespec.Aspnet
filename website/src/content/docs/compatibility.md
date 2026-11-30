---
title: Compatibility
description: What a new version may change, from 1.0 on.
---

This applies from version `1.0.0`. A release before it may break something, and its [notes](/releases/) say what.

Versions follow [Semantic Versioning](https://semver.org): only a new major version, such as `2.0.0`, may break what is listed here ([ADR 0124](/decisions/0124-promise-compatibility-from-1-0/)).

## What is kept

For the same spec and options, a new minor or patch version keeps:

| Area | Kept |
|---|---|
| Spec | A spec that compiled still compiles, unless it was generated wrongly or unsafely, and the [authorization decorators](/authorization/) mean the same |
| Settings | The [options](/options/), their values and their defaults |
| Your code | The names, namespaces and shapes of what you write against: models, enums and unions, with `IsSet` and `Value` of merge-patch properties, service interfaces, result types, `IRequestContext`, `FileContent`, `PageLinks`, validator interfaces, `Add<Name>Api()`, `Use<Name>Api()`, `Map<Name>Api()` and `Separate<Name>Authentication()`, and `AddGeneratedJson()` and `JsonSetup.Configure` |
| Configuration | The settings sections of [authentication schemes](/authorization/#authentication) and [cross-site requests](/minimal-api/#cross-site-requests), and the `Spec.` prefix of generated policies |
| Documented use | Anything else these pages tell you to call or configure, unless this page says otherwise |
| The wire | Which requests are accepted, what is answered, and who may call |
| Your files | Files of the host project are written only when missing, and are never changed or deleted |

## What may change in a minor or patch version

- **Fixes.** Where generated code did not compile, did not do what the spec says or was unsafe, it is corrected. The release notes say so under breaking changes when a program or client could notice.
- **Security.** A fix may refuse a request or a caller that was let through before.
- **Support.** A spec that was refused may be generated, and new options and decorators may be added.
- **Warnings.** New warnings may be reported. A build with `--warn-as-error` then needs the spec changed or the warning suppressed.
- **Inside the generated project.** The text of generated files, endpoint classes and controllers with their methods and what those return, even where a [unit test calls them](/minimal-api/#testing), and the served OpenAPI document where it moves closer to `@typespec/openapi3`.
- **Dependencies.** Newer patch and minor versions of the packages a new host project refers to. Your existing project files are not changed.

## What is supported

| Needs | Version |
|---|---|
| .NET | 11 |
| Node.js | 22 or later |
| `@typespec/compiler` and `@typespec/http` | 1.18 or later 1.x |
| `@typespec/openapi`, optional | 1.18 or later 1.x |
| `@typespec/versioning`, optional | 0.88 or later, below 1.0 |

Dropping any of these is a breaking change. TypeSpec libraries below 1.0 may change what they do between releases; a version of the emitter is tested with the versions in its lockfile.

Fixes are made in the newest minor version only.
