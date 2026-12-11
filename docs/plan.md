> Historical: this is the plan as first agreed. Decisions since, such as writing C# as text, are in [the decision records](decisions/README.md).

# Project plan: TypeSpec emitter for ASP.NET Core servers

Researched 2026-11-27. The [GitHub issues](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues) are the live copy; this document records the plan they were created from.

## Goal

A new TypeSpec emitter that generates C# ASP.NET Core servers in either **Minimal API** or **controller** style. Both styles share one **service layer**: the emitter generates the interfaces, you write the implementations. The emitter also adds the **authorization** features TypeSpec lacks.

## Decisions

| Topic | Decision |
|---|---|
| Starting point | New emitter on the TypeSpec emitter framework and Alloy C#. Microsoft's alpha is reference only. |
| Target | .NET 11 and C# 15 only (standard-term support, ends 2028-11-14) |
| Styles | Minimal API and controllers, selected by an emitter option |
| Service layer | One interface per TypeSpec interface |
| Service results | C# 15 union types, one per operation |
| Layout | A generated project (rebuilt every compile) and a host project (created once, never overwritten) |
| Authorization | New decorators for roles, named policies, claims and scopes |
| Pull requests | Reviewed with Claude Opus, fixed, then merged |
| Releases | A version tag creates a GitHub release with notes reviewed in a pull request, and a stable one publishes the package to npm; nothing goes to NuGet |
| Documentation | Site built with Astro |
| Required for 1.0 | Versioning, pagination, file upload and download ([ADR 0109](decisions/0109-move-multipart-and-streaming-after-1-0.md)) |

## Research findings that shape the plan

- `@typespec/http-server-csharp` is still alpha (0.58.0-alpha.34). It emits controllers, and has open bugs on compile failures, type naming, missing `using` lines and `JsonNode` fallbacks.
- TypeSpec has **authentication** (`@useAuth` with Basic, Bearer, API key, OAuth2, OpenID Connect, `NoAuth`). The pages read show no roles, policies or claims.
- Microsoft recommends Minimal APIs for new projects. Controllers remain supported.
- `AddValidation()` covers Minimal APIs, not MVC. The two styles validate through different mechanisms and need parity tests.
- MVC does not support Native AOT, so AOT can only ever apply to Minimal API output.
- C# 15 unions are on by default for `net11.0`. A union cannot list the same type twice (CS0111), so each response needs its own case type.

## Target output

> Superseded: the host projects go to a separate `host-output-dir`. See [the architecture](architecture.md#output-layout).

```text
<output>/
  <Name>.slnx
  <Name>.Generated/    rebuilt on every compile: models, results, service interfaces,
                       endpoints or controllers, auth policies, DI extensions
  <Name>.Api/          created once: Program.cs, Services/, appsettings, csproj
  <Name>.Api.Tests/    created once, optional
```

Illustrative service contract, as confirmed by the [spike](../spikes/csharp-unions/README.md):

```csharp
public union ReadWidgetResult(ReadWidgetResult.Ok, ReadWidgetResult.NotFound)
{
    public sealed record Ok(Widget Body);
    public sealed record NotFound(Error Body);
}

public interface IWidgetsService
{
    Task<ReadWidgetResult> ReadAsync(string id, CancellationToken cancellationToken);
}
```

## Milestones

| Milestone | Outcome |
|---|---|
| M0 Foundations | Repo builds, tests and CI run, releases and docs site work, risky assumptions proven |
| M1 Types and models | Every TypeSpec data type becomes compiling C# |
| M2 Service layer and project layout | Interfaces, result unions, scaffolded solution |
| M3 Minimal API | First end-to-end running server |
| M4 Controllers | Same behavior in controller style |
| M5 Authentication and authorization | `@useAuth` plus new authorization decorators |
| M6 Advanced HTTP features | Versioning, pagination, files |
| M7 Release 1.0 | Conformance, docs, 1.0 release |

M3 comes before M4 so the shared layer is proven once before the second style is added.

Work not planned for a version is not in a milestone: its issues carry the `backlog` label ([ADR 0146](decisions/0146-label-unplanned-issues-instead-of-a-backlog-milestone.md)).

---

<!-- issues:start -->

## Milestone: M0 Foundations
> Repo builds, tests and CI run, releases and the docs site work, and the risky assumptions are proven.

### F1: Choose package name, license and naming conventions
Labels: type:decision, area:infra

Decide the npm package name, TypeSpec library namespace (used by our decorators), license, and default C# root namespace and project naming.

**Done when**
- [ ] Decisions are recorded in `docs/decisions/`
- [ ] The npm name is confirmed available

### F2: Scaffold the emitter package
Labels: type:feature, area:infra
Depends on: F1

Start from `tsp init --template emitter-ts`. TypeScript, ESM, Node 22 or later, TypeSpec compiler 1.18, `@typespec/http`, `@typespec/emitter-framework`, `@alloy-js/core`, `@alloy-js/csharp`, `@alloy-js/msbuild`.

**Tasks**
- [ ] `createTypeSpecLibrary` with diagnostics, state keys and an options schema
- [ ] `$onEmit` that respects `noEmit` and writes to `emitterOutputDir`
- [ ] Lint, format and build scripts; pinned versions so only one `@alloy-js/core` is installed
- [ ] Contributor setup notes (Node, .NET 11 SDK)

**Done when**
- [ ] `tsp compile` with the emitter produces a placeholder file

### F3: Emitter test harness
Labels: type:feature, area:testing
Depends on: F2

vitest with `createTester` from `@typespec/compiler/testing`, plus helpers to assert on emitted files and diagnostics.

**Done when**
- [ ] Snapshot and targeted assertion tests run with one command
- [ ] A sample diagnostic test exists

### F4: CI that compiles the generated C#
Labels: type:feature, area:testing, area:infra
Depends on: F3

GitHub Actions: build and test the emitter, then generate sample specs and run `dotnet build` with warnings as errors, then `dotnet test`.

**Tasks**
- [ ] A hand-written test project that compiles emitter output before project scaffolding exists

**Done when**
- [ ] A pull request fails if generated code does not compile
- [ ] The job runs for each output style once that style exists

### F5: Spike: C# 15 unions and Alloy C# capabilities
Labels: type:spike, area:service
Depends on: F2

Prove the riskiest assumptions with throwaway code.

**Questions**
- [ ] Can Alloy C# emit `union` declarations, or do we need our own component (or an upstream change)?
- [ ] Case type naming and placement (namespace-level or nested), including generic operations
- [ ] Exhaustive `switch` mapping, the default (null) union value, and boxing of value-type cases
- [ ] Mapping to `Results<...>`, which has a limited number of type arguments: what happens when an operation has more responses?
- [ ] Does `AddValidation()` work for types declared in a referenced class library, and when is `[ValidatableType]` needed on generated types (confirm the analyzer ID, reported as ASP0037)
- [ ] Does System.Text.Json serialize and deserialize unions, or is a custom converter needed?
- [ ] What schema does `Microsoft.AspNetCore.OpenApi` produce for a union and for `Results<>`?
- [ ] Confirm that `net11.0` needs no `LangVersion` setting for unions

**Done when**
- [ ] A written decision with a compiling sample for each question

### F6: Write the architecture and generated-code conventions document
Labels: type:docs, area:infra
Depends on: F5

Pipeline (TypeSpec program to intermediate model to Alloy components), the boundary between shared and style-specific code, naming rules, file headers, nullable settings and regeneration rules.

**Host rule**
- [ ] All service registration and pipeline setup lives in generated extensions, so features added later never require editing `Program.cs`
- [ ] Generated code fails at startup, naming the section, when required configuration is missing
- [ ] Decide file headers, including any license notice

**Done when**
- [ ] Both styles are described as consumers of one shared intermediate model

### F7: Define emitter options
Labels: type:feature, area:infra
Depends on: F2

Initial set: `style` (`minimal` default, `controllers`), `project-name`, `root-namespace`, `scaffold-host`, `scaffold-tests`, `mocks`, `openapi`, `collection-type`, `skip-format`.

**Done when**
- [ ] Options are schema-validated with defaults
- [ ] Invalid combinations produce diagnostics

### P1: Define the pull request workflow: Opus review, fix, merge
Labels: type:docs, area:infra

Open a pull request, review it with Claude Opus, fix the problems, then merge. Tracked in [issue 58](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/58).

### P2: Write release notes and review them in a pull request
Labels: type:feature, area:infra
Depends on: P1

Notes are committed, reviewed with Claude Opus and merged before the tag. Tracked in [issue 59](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/59).

### P3: Create a GitHub release when a version tag is pushed
Labels: type:feature, area:infra
Depends on: F4, P2

The tag creates the release from the reviewed notes, and a stable one publishes the package to npm. Tracked in [issue 60](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/60).

### P4: Create the documentation site with Astro
Labels: type:docs, area:infra
Depends on: F2

Starlight is the proposed theme. Hosting and visibility are open. Tracked in [issue 61](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/61).

### P5: Deploy the documentation site as part of a release
Labels: type:feature, area:infra
Depends on: P3, P4

A tagged release updates the site, including release notes. Tracked in [issue 62](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/62).

### F8: Decide service shapes for versioning and streaming
Labels: type:decision, area:service
Depends on: F5

Both change the service interfaces and result unions, so they are decided before those are generated. Implementation stays with the versioning and streaming issues.

**Settle**
- [ ] One service interface across versions, or one per version
- [ ] How streaming results (`IAsyncEnumerable`) appear in a result union

**Done when**
- [ ] An ADR with a compiling sample for each

## Milestone: M1 Types and models
> Every TypeSpec data type becomes compiling, idiomatic C#.

### T1: Intermediate model for services, operations and types
Labels: type:feature, area:core
Depends on: F6

Walk the program and HTTP library into a style-neutral model: services, groups, operations, parameters, bodies, responses, auth and docs. Handle templates, spread, `is`, `extends` and visibility.

**Done when**
- [ ] The model is covered by tests independent of C# output

### T2: Naming and namespace engine
Labels: type:feature, area:core
Depends on: T1

Deterministic C# names for namespaces, types, members and files; keyword escaping; collisions; anonymous and template-instantiated types.

The alpha emitter has bugs here to turn into regression tests: `_2` suffixes, wrong file names and generic numbered names (`microsoft/typespec#11448`).

**Also decide**
- [ ] Default names when a spec declares several services or no service namespace, recorded as an ADR

**Done when**
- [ ] No numbered fallback names without a diagnostic
- [ ] Output is identical across repeated runs

### T3: Scalar and built-in type mapping
Labels: type:feature, area:models
Depends on: T1, F4

Numerics, `decimal`, date and time types, `duration`, `url`, `bytes`, custom scalars, `@encode` and format handling with matching JSON converters.

**Done when**
- [ ] Round-trip serialization tests pass for every scalar and encoding

### T4: Models, inheritance and nullability
Labels: type:feature, area:models
Depends on: T2, T3, F4

Records or classes (decide and document), optional against nullable, defaults, `required` members, `Record<T>` and additional properties, `never` properties, `@encodedName`, XML doc comments from `@doc`.

**Done when**
- [ ] Covers `Record<unknown>[]` with correct `using` lines (`microsoft/typespec#11733`)
- [ ] No `JsonNode` or `object` unless the spec says `unknown`

### T5: Enums, unions and discriminated types
Labels: type:feature, area:models
Depends on: T4

Closed and extensible enums, literal types, named unions, `@discriminator`, `@discriminated` and polymorphism, mapped to C# 15 unions or `JsonPolymorphic` as appropriate.

C# unions carry no `$type` discriminator, so same-shaped cases need a classifier.

**Done when**
- [ ] Wire format matches the spec for each case
- [ ] Unsupported shapes produce clear diagnostics

### T6: Request and response models per visibility
Labels: type:feature, area:models
Depends on: T4

Apply lifecycle visibility so read-only fields cannot be posted (over-posting protection). Include merge-patch request models.

**Done when**
- [ ] Create, update and read shapes differ where the spec says so

### T7: Validation attributes
Labels: type:feature, area:models, area:validation
Depends on: T4, F5

Map `@minLength`, `@maxLength`, `@pattern`, `@minValue`, `@maxValue`, `@minItems`, `@maxItems`, `@format`, `@minValueExclusive`, `@maxValueExclusive` and required-ness to DataAnnotations; generate custom attributes where none exists.

**Done when**
- [ ] Each constraint is verified with `Validator.TryValidateObject`

### T8: JSON serialization setup
Labels: type:feature, area:models
Depends on: T5, F4

System.Text.Json options, enum string converters, unmapped-member policy and a single generated registration method used by both styles.

**Done when**
- [ ] Property names and enum values match the OpenAPI output for the same spec

## Milestone: M2 Service layer and project layout
> The developer-facing contract and the solution it lives in.

### S1: Generate service interfaces
Labels: type:feature, area:service
Depends on: T1, T2, F8

One interface per TypeSpec interface (and a rule for operations outside an interface). Async methods, `CancellationToken` last, typed parameters, XML docs.

**Done when**
- [ ] Interfaces have no dependency on HTTP result types

### S2: Generate per-operation result unions
Labels: type:feature, area:service
Depends on: S1, F5, T5

A union per operation with one case type per declared response, including status ranges, default error responses, response headers and no-content cases.

**Done when**
- [ ] Two statuses sharing a payload type remain distinct
- [ ] A consumer missing a case gets a compiler diagnostic

### S3: Request context for services
Labels: type:feature, area:service
Depends on: S1

Decide and implement how a service reaches the current user, request headers and other request data without depending on `HttpContext` directly.

**Done when**
- [ ] Documented, testable with a fake, and free of style-specific types

### S4: Solution and project scaffolding
Labels: type:feature, area:scaffold
Depends on: F7, S1

Generated class library, host web project (`net11.0`, nullable enabled), solution file and optional test project.

**Done when**
- [ ] `dotnet build` succeeds on a fresh emit

### S5: Safe regeneration
Labels: type:feature, area:scaffold
Depends on: S4

Track emitted files in a manifest. Delete only stale files listed there. Never overwrite host files.

**Done when**
- [ ] Test: edit host files, change the spec, re-emit, edits survive
- [ ] Test: removing an operation removes its generated files only
- [ ] Adding `@useAuth` to an existing spec needs no host edit, or a message says exactly what configuration to add
- [ ] A scaffold-once file is created when missing and left alone when present

### S6: Service stubs and mock implementations
Labels: type:feature, area:service, area:scaffold
Depends on: S2, S4

Stubs that return a not-implemented problem response, or sample data when `mocks` is on (using `@example` where present).

**Done when**
- [ ] Unit tests show each stub returns the not-implemented result
- [ ] A new interface gets a new stub; existing stubs are untouched
- [ ] The stubs compile for every sample spec (`microsoft/typespec#12618`)

### S7: Dependency injection registration
Labels: type:feature, area:service
Depends on: S1, S4

Generated `Add<Name>Api()` extension plus scaffolded registrations with scoped lifetime by default. Startup fails clearly when a service is missing.

**Host wiring**
- [ ] Generated `Add<Name>Api()` and `Map<Name>Api()` (or `Use...`) extensions hold all registration and pipeline setup
- [ ] `Map<Name>Api()` checks each service interface with `IServiceProviderIsService` and throws, listing the missing ones

**Done when**
- [ ] Scope validation and build validation pass in Development
- [ ] A test with an unregistered service fails at startup with its name

## Milestone: M3 Minimal API
> The first end-to-end running server, following Microsoft Learn guidance.

### MA1: Route groups and endpoint extension classes
Labels: type:feature, area:minimal-api
Depends on: S2, S7, S3

One static class per group with a `RouteGroupBuilder` extension; `MapGroup`, tags and shared metadata at group level; one `Map<Name>Api()` entry point; named static handlers.

**Done when**
- [ ] Routes, including shared routes, match the spec

### MA2: Parameter binding
Labels: type:feature, area:minimal-api
Depends on: MA1

Explicit `[FromRoute]`, `[FromQuery]`, `[FromHeader]`, `[FromBody]`; arrays and explode styles; optional values and defaults; `[FromBody]` on GET and DELETE where needed.

**Done when**
- [ ] Binding tests cover each location and encoding

### MA3: Map result unions to TypedResults
Labels: type:feature, area:minimal-api
Depends on: MA1

Handlers return `Results<...>` of `TypedResults` through an exhaustive switch; set headers and `Location`; nest `Results<>` for operations with more than six responses (ADR 0023).

**Done when**
- [ ] Every declared status, content type and header is produced

### MA4: Validation
Labels: type:feature, area:minimal-api, area:validation
Depends on: MA2, T7

Wire `AddValidation()` in the generated assembly and handle nested models.

**Done when**
- [ ] Invalid input returns 400 problem details without reaching the service
- [ ] Every mapped constraint is enforced over HTTP

### MA5: Error handling and problem details
Labels: type:feature, area:minimal-api, area:errors
Depends on: MA3

`AddProblemDetails`, `UseExceptionHandler`, `UseStatusCodePages`, developer page only in Development, consistent binding-failure bodies (`ThrowOnBadRequest`), and mapping of `@error` models.

**Done when**
- [ ] Error bodies match the spec; no exception details outside Development

### MA6: OpenAPI metadata
Labels: type:feature, area:minimal-api, area:openapi
Depends on: MA3

`AddOpenApi`, `WithName` (unique operation IDs), summaries, descriptions, deprecation, error response metadata.

**Done when**
- [ ] A test compares the runtime document with `@typespec/openapi3` output for routes, statuses and schemas

### MA7: End-to-end sample and integration tests
Labels: type:feature, area:minimal-api, area:testing
Depends on: MA4, MA5, MA6, S6, F4

Widget-style sample with `WebApplicationFactory` tests, plus handler unit tests that assert on typed results.

**Done when**
- [ ] CI builds, runs and tests the sample
- [ ] A freshly generated project starts and answers every route

## Milestone: M4 Controllers
> The same behavior and service layer in controller style.

### C1: Generate controllers
Labels: type:feature, area:controllers
Depends on: MA7, S3

`ControllerBase` with `[ApiController]`, attribute routing, constructor-injected service, thin actions with `CancellationToken`.

**Done when**
- [ ] Switching `style` changes no service interface or model

### C2: Binding and content negotiation
Labels: type:feature, area:controllers
Depends on: C1

Explicit binding attributes, `[Consumes]` and `[Produces]`.

**Done when**
- [ ] The Minimal API binding tests pass against controllers

### C3: Map result unions to action results
Labels: type:feature, area:controllers
Depends on: C1

Choose between `ActionResult<T>` where possible and returning `Results<...>` (which could share the Minimal API mapping), with `[ProducesResponseType<T>]` for every status, `Location` headers.

**Done when**
- [ ] Every declared response is produced and documented

### C4: Validation and error handling
Labels: type:feature, area:controllers, area:validation, area:errors
Depends on: C2, C3

Automatic `[ApiController]` 400s and `ValidationProblemDetails`, shaped to match Minimal API output; shared exception handling.

**Done when**
- [ ] Both styles enforce the same constraints and return the same error bodies for the same bad request

### C5: OpenAPI metadata for controllers
Labels: type:feature, area:controllers, area:openapi
Depends on: C3

Explicit attributes rather than API conventions (their analyzers are deprecated).

**Done when**
- [ ] The OpenAPI comparison test passes

### C6: Cross-style parity test suite
Labels: type:feature, area:testing
Depends on: C4, C5

One set of HTTP tests run against both generated servers.

**Done when**
- [ ] CI runs the suite for both styles; known differences are documented
- [ ] Generated controller projects answer every route
- [ ] Request context and validation constraints behave the same in both styles

## Milestone: M5 Authentication and authorization
> Spec-declared security, plus the roles, policies and claims TypeSpec lacks.

### A1: Design the authorization decorators
Labels: type:decision, area:auth
Depends on: F6

Proposed: `@requiresRole`, `@requiresPolicy`, `@requiresClaim`, `@requiresScope`, on namespaces, interfaces and operations.

**Settle**
- [ ] AND and OR rules within one decorator and across several
- [ ] Inheritance and override from parent to child, and interaction with `NoAuth`
- [ ] How scopes relate to OAuth2 scopes already in `@useAuth`
- [ ] Default for operations with no auth in the spec: anonymous, or an option that requires auth through a fallback policy

**Done when**
- [ ] Decision record with a truth table of combined cases

### A2: Implement the decorator library
Labels: type:feature, area:auth
Depends on: A1, F2

`extern dec` declarations, state storage, effective-requirement resolver, and diagnostics (for example, a requirement on an anonymous operation).

**Done when**
- [ ] Tests cover every row of the truth table

### A3: Authentication from useAuth
Labels: type:feature, area:auth
Depends on: S4, T1

Bearer, OAuth2 and OpenID Connect via `AddJwtBearer` with configuration in appsettings. No secrets in generated files.

**Done when**
- [ ] Unit tests show the handler accepts valid locally issued test tokens and rejects missing or invalid ones
- [ ] Startup fails, naming the section, when configuration is missing

### A4: API key and Basic authentication handlers
Labels: type:feature, area:auth
Depends on: A3

Generated authentication handlers (header, query, cookie) calling a validator interface the developer implements.

**Done when**
- [ ] Stubs reject every credential until implemented

### A5: Scheme combinations and anonymous access
Labels: type:feature, area:auth
Depends on: A3, A4

Alternatives (`|`), all-required lists, per-operation overrides and `NoAuth`.

**Done when**
- [ ] Unsupported combinations produce diagnostics rather than weaker security

### A6: Generate authorization policies
Labels: type:feature, area:auth
Depends on: A2, A3

Policies, requirements and handlers for roles, claims and scopes (including space-delimited `scope` and `scp` claims). Named policies are declared by the developer, and startup fails if one is missing.

**Done when**
- [ ] Unit tests evaluate each policy for allowed and denied users
- [ ] Scope checks work with and without JwtBearer inbound claim mapping, which renames `scp`

### A7: Apply authorization in both styles
Labels: type:feature, area:auth, area:minimal-api, area:controllers
Depends on: A5, A6, C6

`RequireAuthorization` and `AllowAnonymous` for Minimal APIs; `[Authorize]` and `[AllowAnonymous]` for controllers.

**Done when**
- [ ] End-to-end 401 and 403 tests, with one auth test matrix, pass against both styles

### A8: Security review of the auth output
Labels: type:security, area:auth
Depends on: A7

Review fail-open paths, inheritance mistakes, CORS ordering, error leakage and defaults.

**Done when**
- [ ] Findings are fixed or tracked

## Milestone: M6 Advanced HTTP features
> The advanced features required for 1.0, in both styles. Multipart and streaming moved after 1.0 ([ADR 0109](decisions/0109-move-multipart-and-streaming-after-1-0.md)).

### H1: API versioning
Labels: type:feature, area:versioning
Depends on: C6

`@typespec/versioning` mapped to versioned routes and contracts. Start with research: the Asp.Versioning documentation was not reviewed during planning. Services and models are generated per version (ADR 0020).

**Done when**
- [ ] `@added`, `@removed`, `@renamedFrom`, `@madeOptional` and type changes are tested for two or more versions

### H2: Pagination
Labels: type:feature, area:pagination
Depends on: C6

`@list`, `@pageItems`, offset, page and continuation token parameters, next and previous links, with helpers for building them.

**Done when**
- [ ] Client-driven and server-driven paging tests pass in both styles

### H3: File upload and download
Labels: type:feature, area:files
Depends on: C6

`Http.File`, content type and filename, textual files, streaming bodies and size limits.

**Done when**
- [ ] Large files are not buffered fully in memory

### H4: Multipart requests
Labels: type:feature, area:files
Depends on: H3

`@multipartBody` and `HttpPart`, repeated parts, mixed content, and antiforgery behavior for form posts.

**Done when**
- [ ] Part names, cardinality and content types match the spec

### H5: Streaming and server-sent events
Labels: type:feature, area:streaming
Depends on: C6

`@typespec/streams`, `@typespec/sse` and `@typespec/events`: `IAsyncEnumerable` in services, SSE and JSON Lines on the wire, terminal events and cancellation. Check the SSE decorator reference first (not reviewed during planning).

**Done when**
- [ ] Client disconnect cancels the service enumeration

## Milestone: M7 Release 1.0
> Proven, documented and published.

### R1: HTTP specs conformance with Spector
Labels: type:feature, area:testing
Depends on: H1, H2, H4, H5

Run `@typespec/http-specs` scenarios against generated servers in both styles. Check how server emitters integrate with Spector, since its mock client is the relevant half.

**Done when**
- [ ] CI reports coverage; unsupported scenarios are listed

### R2: Regression specs from known alpha bugs
Labels: type:feature, area:testing
Depends on: C6, H1, H2

Reproduce `microsoft/typespec` issues `12618`, `12366`, `12365`, `12367`, `11733`, `11448` and `11446`, plus a large ARM-style spec.

**Done when**
- [ ] Each reproduces as a passing test

### R3: Diagnostics for unsupported features
Labels: type:feature, area:core
Depends on: H1, H2, H3, H4, H5, A7

Every unsupported construct reports a diagnostic with a source location.

**Done when**
- [ ] No silently dropped or loosely typed output

### R4: User documentation and samples
Labels: type:docs
Depends on: H1, H2, H4, H5, A7, P4

Quick start, options, service layer guide, authorization guide, regeneration rules, one sample per style, and a migration note from the alpha emitter. Content goes into the documentation site. Explain how to install from npm.

**Done when**
- [ ] A new user reaches a running server from the quick start alone

### R5: 1.0 release
Labels: type:feature, area:infra
Depends on: R1, R2, R3, R4, A8, P5

Changelog, compatibility policy and a dependency update bot, released through the tag-driven workflow. Stable versions are published to npm; nothing goes to NuGet.

**Done when**
- [ ] `v1.0.0` is tagged, released with reviewed notes, and installs by the method chosen in the release workflow issue

## Backlog
> Wanted after 1.0. These are some of the issues labelled `backlog`; the [label on GitHub](https://github.com/two4suited/Sheridan.Typespec.Aspnet/labels/backlog) is the full list.

### B1: Resource-based authorization hooks
Labels: type:spike, area:auth

Let the service layer authorize against a loaded object through `IAuthorizationService`. Done: see [ADR 0172](decisions/0172-authorize-against-a-loaded-object-with-an-injected-authorizer.md).

### B2: Native AOT for Minimal API output
Labels: type:spike, area:minimal-api

`CreateSlimBuilder`, `PublishAot` and a generated `JsonSerializerContext`. Check union and validation support under AOT. Controllers cannot support AOT. Spike done: see [ADR 0175](decisions/0175-support-native-aot-for-minimal-api-output.md); the first step of the option is built in [issue 320](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/320).

### B3: .NET 10 LTS target
Labels: type:spike, area:core

Needs a result shape without C# 15 unions. Decided not to support .NET 10: see [ADR 0174](decisions/0174-stay-on-net-11-and-csharp-15-only.md).

### B4: Handler-per-operation service style
Labels: type:spike, area:service

An option generating one handler interface per operation. Done: see [ADR 0173](decisions/0173-generate-a-handler-interface-for-each-operation.md).

<!-- issues:end -->

## Sources

- [TypeSpec C# server emitter options](https://typespec.io/docs/emitters/servers/http-server-csharp/reference/emitter/)
- [Emitter source and package.json](https://github.com/microsoft/typespec/tree/main/packages/http-server-csharp)
- [TypeSpec authentication](https://typespec.io/docs/libraries/http/authentication/)
- [Writing emitters](https://typespec.io/docs/extending-typespec/emitters-basics/) and [testing](https://typespec.io/docs/extending-typespec/testing/)
- [Creating decorators](https://typespec.io/docs/extending-typespec/create-decorators/)
- [ASP.NET Core APIs overview](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/apis?view=aspnetcore-11.0)
- [Minimal APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis?view=aspnetcore-11.0)
- [Controller-based web APIs](https://learn.microsoft.com/en-us/aspnet/core/web-api/?view=aspnetcore-11.0)
- [Validation](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/validation?view=aspnetcore-11.0)
- [Error handling in APIs](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/error-handling-api?view=aspnetcore-11.0)
- [Policy-based authorization](https://learn.microsoft.com/en-us/aspnet/core/security/authorization/policies?view=aspnetcore-11.0)
- [Native AOT](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/native-aot?view=aspnetcore-11.0)
- [What is new in C# 15](https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-15)
- [C# 15 unions](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/union)
- [.NET support policy](https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core)
