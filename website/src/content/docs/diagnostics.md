---
title: Diagnostics
description: Errors and warnings the emitter reports, and what to do about them.
---

Codes are prefixed with `sheridan-typespec-aspnet/`. When there is an error, nothing usable is generated.

A diagnostic about your spec points at the place that caused it. One about options or the files of your project has no place in the spec.

Some things are left out by design, with nothing reported:

- Types that no operation uses.
- An `@overload` on the same route as its base, which is the same endpoint: the base's signature is generated.
- Properties typed `never`, which are never sent.

| Code | Severity | Meaning | What to do |
|---|---|---|---|
| `invalid-name` | Error | `project-name` or `root-namespace` is not a C# namespace | Use dot-separated identifiers that are not C# keywords, such as `Acme.Widgets` |
| `invalid-service-name` | Error | The service namespace cannot be used as a C# namespace | Set [`project-name`](/options/) |
| `host-inside-generated` | Error | The host folder is inside the emitter output folder, which holds rebuilt files | Set [`host-output-dir`](/options/) to another folder |
| `generated-inside-host` | Error | The emitter output folder is inside the host or test project folder | Set `emitter-output-dir` or [`host-output-dir`](/options/) to another folder |
| `reserved-namespace` | Error | The root namespace starts with `Program` | Set [`project-name` or `root-namespace`](/options/) |
| `manifest-unreadable` | Warning | The list of generated files cannot be read, so old ones are not deleted | Delete files the spec no longer produces |
| `stale-file-kept` | Warning | A file that is no longer generated was changed, cannot be read, or is reached through a link | Delete it yourself |
| `host-reference-stale` | Warning | Your host project does not refer to the generated project | Use the reference path in the message |
| `solution-missing-project` | Warning | The solution lacks the test project | Add the project in the message to it |
| `unsupported-type` | Error | The spec uses something that cannot be generated yet, such as a union whose cases cannot be told apart, a property redeclared with another type, or a multipart or streaming body | Change the type at the reported location |
| `operation-outside-service` | Warning | An operation is declared outside every `@service` namespace, so no server is generated for it. One that a served operation reuses with `is` or `extends` is not reported | Move it into the service, or suppress the warning |
| `unsupported-route` | Error | ASP.NET Core cannot map the route: a `;`, `.` or `#` path expansion, a parameter name holding `{ } / ? * : =` or used twice, two parameters with nothing between them, or an optional or reserved parameter that is not alone at the end | Change the route |
| `ambiguous-route` | Error | Operations share a verb and route, and nothing in a request tells two of them apart | Give each a different content type on a required body, or a different fixed value of the same required query parameter or header |
| `server-path-ignored` | Warning | The `@server` paths of a service differ, or hold a parameter, so [routes start at the root](/minimal-api/#server-paths) | Give every server the same path without parameters, or add the path in your host |
| `versioning-unavailable` | Error | The service uses `@versioned`, and `@typespec/versioning` cannot be loaded | Install it beside the emitter |
| `version-cookie` | Error | A cookie is typed as the version enum, which cannot choose a [version](/versioning/) | Send it in the path, query or a header |
| `negative-body-size` | Error | `@maxRequestBodySize` is below zero | Give a size in bytes |
| `optional-version-parameter` | Error | A query parameter or header typed as the version enum is optional, so a request could name no [version](/versioning/) | Make it required |
| `project-name-required` | Error | The spec declares several services | Set [`project-name`](/options/) |
| `default-project-name` | Warning | The spec declares no service namespace, so the project is `ServiceProject` | Declare one, or set `project-name` |
| `name-collision` | Warning | A C# name is already used, by another type, property, namespace or common .NET type, so a different one is used | Rename one, or use `@friendlyName` |
| `name-too-long` | Warning | A name is too long for a file name, so it is shortened | Use `@friendlyName` |
| `unsupported-encoding` | Error | An `@encode` combination has no converter, or is used where one cannot apply | Use a supported encoding |
| `body-encoding-not-applied` | Warning | A body that is not a model has an `@encode` that cannot be generated, such as one of your own naming: its values are sent as if it were not there | Use a supported encoding |
| `default-not-applied` | Warning | A default value has a type C# cannot write as a literal | Set the value in your service |
| `constraint-not-checked` | Warning | A constraint applies to a type it cannot be checked on, such as a date range or a length on a `url`, uses a pattern .NET cannot run, limits the number of items in a union with several cases that are lists, or is one on what a type holding itself holds again | Check it in your service, or change the pattern |
| `deprecated-option` | Warning | [`skip-format`](/options/) is set. It has no effect, and is removed in 2.0 | Remove it from `tspconfig.yaml` or the `--option` arguments |
| `requires-host` | Warning | An option that only affects the host project is set while `scaffold-host` is off | Remove the option, or turn `scaffold-host` on |
| `empty-requirement` | Error | An [authorization decorator](/authorization/) names no value or a blank one, or a scope holding a space | Name at least one value, each scope on its own |
| `overload-authorization` | Error | An overload on the route of its base declares other authentication or requirements | Declare them on the base operation |
| `requirement-on-anonymous` | Error | A requirement is declared where `NoAuth` lets anyone call, so it would be ignored | Remove it, or declare authentication other than `NoAuth` |
| `unapplied-authentication` | Warning | A namespace's `NoAuth` opens an operation, though what it [comes from](/authorization/#operations-declared-elsewhere) declares authentication | Declare `@useAuth` on the operation or its interface |
| `unapplied-requirement` | Warning | `is` copies an operation without a requirement of the interface or namespace [around its source](/authorization/#operations-declared-elsewhere) | Declare it on the operation or around it |
| `unread-anonymous` | Error | TypeSpec takes the service's `NoAuth` for an operation the service is [not around](/authorization/#operations-declared-elsewhere) | Declare `@useAuth` on the operation or its interface |
| `combined-no-auth` | Error | `@useAuth` requires `NoAuth` together with another scheme | Offer `NoAuth` as an alternative, or remove it |
| `empty-authentication` | Error | `@useAuth` names no scheme | Use `NoAuth` to allow anonymous calls, or name a scheme |
| `host-authentication-missing` | Warning | Your host's settings files do not configure a [scheme](/authorization/#authentication) of the spec | Add the section in the message, or configure the scheme another way |
| `duplicate-scheme` | Error | Two authentication schemes have one name but differ, or names that differ only in case or punctuation | Declare each as a model with its own name |
| `unsupported-authentication` | Error | An operation asks for HTTP authentication other than Bearer or Basic, or requires together two schemes that read the same header, query value or cookie | Use a generated scheme, or offer them as alternatives |
| `recursive-union` | Error | A union holds itself through a model, or a list or dictionary in a model, with no `@discriminated` union on the way, and asking for the OpenAPI document would fail or stop the server | Set [`openapi`](/options/) to `false`, or remove the cycle |
| `scheme-documented-once` | Warning | Services sharing a document declare an authentication scheme of one name differently, and the served document describes it once | Name the schemes apart |
| `reserved-policy` | Error | `@requiresPolicy` names a policy starting with `Spec.`, which names the generated ones | Call your policy something else |
