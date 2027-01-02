# Architecture and generated-code conventions

How the emitter is built, and the rules its output follows. Multipart bodies and streaming came after 1.0 ([ADR 0109](decisions/0109-move-multipart-and-streaming-after-1-0.md)); other gaps are in the release notes' known issues. Decisions are recorded in [docs/decisions](decisions/README.md).

## Pipeline

![TypeSpec files are collected into one style-neutral intermediate model, which the shared, Minimal API and controller renderers turn into C# files](images/pipeline.png)

Minimal API and controllers are two consumers of **one** intermediate model ([ADR 0029](decisions/0029-render-both-styles-from-one-intermediate-model.md)).

## Source layout

| Folder | Contents | May use |
|---|---|---|
| `src/*.ts` | The library definition, emitter entry point, options, namespace checks and paths | Everything below |
| `src/model/` | Intermediate model types and the collectors that fill them | Compiler and HTTP library |
| `src/naming/` | C# names, namespaces, collisions | Model |
| `src/render/shared/` | Writers both styles use, including stubs | Model, naming, and the file type of `scaffold/` |
| `src/render/minimal/` | Minimal API writers | Model, naming, shared |
| `src/render/controllers/` | Controller writers | Model, naming, shared |
| `src/scaffold/` | Project, solution and host files, and writing them once, and the manifest of generated files | Model, naming, and the registration lines of the stub writer |

Rules:

- Only `src/model/` reads the TypeSpec program. Renderers read the model.
- The model holds no C# text.
- Renderers write C# as text, with generated and framework types written in full ([ADR 0047](decisions/0047-write-csharp-as-text.md)).
- A style renderer never imports the other style. Anything both need moves to `shared/`.
- Switching `style` changes no model, result, or service interface.

## Intermediate model

Defined in `src/model/types.ts` and filled by `collectModel`.

| Item | Holds |
|---|---|
| Service | Namespace, servers, authentication schemes, groups |
| Group | A TypeSpec interface, or the operations declared directly in a namespace |
| Operation | Verb, route, parameters, request body, responses, authentication alternatives, whether it is anonymous, the requirements a caller must meet, docs |
| Response | Status, range or default, whether it is an error, headers and body per content type |
| Body | A single value, a file, or multipart parts; a body typed `void` is none |
| Type | A table of models, enums, unions and custom scalars, referred to by id |

How TypeSpec constructs appear:

| TypeSpec | Model |
|---|---|
| `T[]`, `is Array<T>` | An array reference |
| `Record<T>` with nothing else | A record reference |
| `...Record<T>`, `extends Record<T>` | `additionalProperties` on the model |
| `extends` | `base` on the derived model, which declares only its own properties |
| `is`, spread | Properties copied into the model |
| `T \| null` | A nullable reference |
| A property typed `never` | Left out |
| `@encode` and validation constraints | Kept on properties; for additional properties, on the model |
| Template instances | One declaration each, with their type arguments |
| Visibility | Applied to request and response bodies, which get their own shapes where they differ |
| Headers or parameters mixed into a body, at any depth | A body shape of the model, under the same name, listing what it leaves out. An explicit `@body` is kept as written |
| `@friendlyName` | Replaces the declared name |
| An enum member used as a type | A reference to that member |
| `@discriminated` unions | The union with its discriminator and envelope |
| Named array and dictionary models | Plain array and record references; their names are not kept |

The authorization decorators are declared in `lib/main.tsp` and `src/decorators.ts`. `src/model/authorization.ts` resolves who may call each operation from them and `@useAuth` ([ADR 0093](decisions/0093-add-requirements-down-the-hierarchy.md)). The generated project sets up JWT bearer handlers for the spec's bearer, OAuth2 and OpenID Connect schemes ([ADR 0098](decisions/0098-configure-jwt-bearer-from-the-frameworks-sections.md)), and for API keys, Basic and other HTTP schemes a handler that asks a validator of the host ([ADR 0099](decisions/0099-judge-keys-and-passwords-with-a-validator-per-scheme.md), [ADR 0152](decisions/0152-judge-other-http-schemes-with-a-validator.md)). It registers a policy for each operation that needs a signed-in caller ([ADR 0101](decisions/0101-judge-each-operation-with-one-generated-policy.md)); each route is put under its policy, or marked anonymous, and an operation that declares no way to sign in needs a default scheme of the host before the app starts ([ADR 0103](decisions/0103-guard-every-generated-route.md)). Services naming a scheme alike share its handler until the host calls `Separate<Name>Authentication()`, which adds handlers named after the service, asked by that service's policies ([ADR 0136](decisions/0136-let-a-host-separate-the-authentication-of-a-service.md)).

Of paging, only that an operation is marked `@list` is collected: its inputs and results are ordinary ones, and a spec with one gets `PageLinks.cs`, which builds relative links from the request ([ADR 0107](decisions/0107-build-page-links-from-the-request.md)). A stream is collected as an `IAsyncEnumerable<T>` ([ADR 0177](decisions/0177-stream-json-lines-and-server-sent-events-as-sequences.md)).

A versioned service is read once for each version, from the snapshot `@typespec/versioning` makes of it (`src/model/versions.ts`). Each is a service of the model with its own groups and types ([ADR 0020](decisions/0020-shape-service-interfaces-per-api-version.md), [ADR 0106](decisions/0106-copy-every-type-and-document-for-each-version.md)). A request chooses the version as the spec declares, or by the start of the path ([ADR 0105](decisions/0105-send-versions-as-the-spec-declares-or-in-the-path.md)): a version in the path is written into the route, and one in the query or a header is a condition of the request selector.

The model is plain data, except that items keep a reference to their TypeSpec source, used only so diagnostics can point at it. A diagnostic is reported once for each place in the spec and wording, however many versions copy it ([ADR 0162](decisions/0162-report-each-warning-once-for-its-place-in-the-spec.md)). A construct the model cannot represent reports a diagnostic, which points at the place in the spec; it is not typed loosely. What is left out by design is listed on the [diagnostics page](../website/src/content/docs/diagnostics.md), and `src/model/outside.ts` warns of operations declared outside every service ([ADR 0112](decisions/0112-warn-of-operations-outside-the-service.md)).

Generated servers are tested against the HTTP specs scenarios that Spector defines: `scripts/conformance.mjs` generates each spec in both styles, and `test/conformance/Host` serves it with services that answer as the scenario expects ([ADR 0113](decisions/0113-test-conformance-with-spector.md)). [Conformance](../website/src/content/docs/conformance.md) says what passes.

## Output layout

Generated code and developer code go to different folders ([ADR 0030](decisions/0030-write-the-host-project-to-its-own-folder.md)).

```text
<emitter-output-dir>/            default: tsp-output/sheridan-typespec-aspnet
  <Name>.Generated/              rebuilt on every compile
<host-output-dir>/               default: server/ in the TypeSpec project folder
  <Name>.slnx                    created when missing
  <Name>.Api/                    created when missing
  <Name>.Api.Tests/              created when missing, optional
```

`<Name>` follows [ADR 0004](decisions/0004-derive-csharp-names-from-service-namespace.md).

- `host-output-dir` is declared as an absolute path option, so `{project-root}` and `{output-dir}` work. The default is computed from the TypeSpec project root.
- Generated files are written with the normal emitter writer, which overwrites, after a check that nothing but a generated file is in the way. Host files need their own writer that skips existing files.
- With `generated-folder: false` the files, and the manifest, go straight into the emitter output folder. With `generated-project: false`, which needs `scaffold-host: false`, no project file is written. Together they generate into a project of the developer ([ADR 0142](decisions/0142-write-generated-code-into-an-existing-project.md)).
- The emitter output folder cannot be inside the host or test project, which would compile its files twice.
- The solution and host project refer to the generated project by relative path. They are never edited, so after `emitter-output-dir` changes, correct the paths yourself. A new project name creates a new solution and host, as their names follow it. Each compile warns when the host project, and the `Directory.Build.props` and `.targets` beside it and above it up to the host folder, do not hold the expected reference, or the solution lacks the test project. A reference made another way, such as through an MSBuild property, is not recognised.
- `tsp compile` must run before `dotnet build`, locally and in CI, whenever the generated folder is not committed.
- All options and defaults are listed in the [README](../README.md#options); the defaults are [ADR 0034](decisions/0034-choose-emitter-option-defaults.md).
- Symbolic links are not resolved when checking that the host folder is outside the generated one.
- With `scaffold-host` off, nothing is written to `host-output-dir`. `scaffold-tests` creates the test project only when it is missing.

## Boundary between generated and developer code

![The generated project holds models, service interfaces, endpoints and setup and is rebuilt on every compile. The host project, which references it, holds your services, Program.cs, settings and tests and is created once](images/projects.png)

| Generated project | Host project |
|---|---|
| Models, results, service interfaces | Service implementations |
| Endpoints or controllers | `Program.cs` |
| `Add<Name>Api()`, `Use<Name>Api()` and `Map<Name>Api()` | Registration of its service implementations |
| Validation, JSON, problem details, OpenAPI, auth setup, cross-site checks | Settings values and secrets |

**Host rule:** all framework registration and pipeline setup lives in the generated extensions. A later feature may need `Program.cs` edited to register a new service implementation ([ADR 0033](decisions/0033-register-services-in-program-cs.md)), or to give what only a host can: validators for API keys, Basic and other HTTP schemes, the policies a spec names, a scheme where the spec declares none, which services to authenticate separately, and `UseCors()` before `Use<Name>Api()`.

What depends on where the app is deployed is the host's too. Outside Development, unless the `EnforceHttps` setting is `false`, the scaffolded `Program.cs` calls `UseHsts()` and `UseHttpsRedirection()` before `Use<Name>Api()` ([ADR 0139](decisions/0139-enforce-https-in-new-hosts.md)). The generated library serves HTTP and HTTPS alike, and an existing host is not changed. ASP.NET Core redirects only when it knows an HTTPS port, and behind a proxy that ends HTTPS the host turns the setting off or reads forwarded headers.

The scaffolded `Program.cs` calls three generated extensions, in `<Name>ApiExtensions.cs`, where `<Name>` is the project name in PascalCase ([ADR 0065](decisions/0065-scaffold-a-host-that-need-not-change.md)). In both styles, `Add<Name>Api()` registers validation, OpenAPI and, when routes are shared, their selector, and with `controllers` the controllers too, and the spec's authentication handlers and policies; `Use<Name>Api()` adds the authentication and authorization middleware, the exception handler, status code pages and a middleware that answers a `NotImplementedException` with a 501 problem ([ADR 0067](decisions/0067-report-unimplemented-operations-by-throwing.md)) and unreadable requests with a 4xx problem (see [HTTP mapping](#http-mapping)).

| Extension | On | Does |
|---|---|---|
| `Add<Name>Api()` | `IServiceCollection` | Registers framework services: JSON, problem details, OpenAPI, auth, and validation or controllers |
| `Use<Name>Api()` | `WebApplication`, called after `Build()`, with only forwarded headers, the HTTPS middleware and `UseCors()` before it, | Adds middleware in a fixed order, calling `UseAuthentication()` and `UseAuthorization()` explicitly when the spec has auth or an operation needs a signed-in caller |
| `Separate<Name>Authentication()` | `IServiceCollection` | Where services share a scheme name, gives one service handlers of its own |
| `Map<Name>Api()` | `WebApplication` | Maps routes, and checks every service interface with `IServiceProviderIsService` |

- A missing service stops startup with an error that prints the registration line to add.
- `Authorization/SignIn.cs` tries the schemes an operation names, one way of `@useAuth` after another. The policy handler uses it to judge a caller, and an operation that offers `NoAuth` beside other schemes uses it to sign in a caller without refusing any: around the handler for Minimal API, and in an authorization filter for controllers ([ADR 0188](decisions/0188-sign-in-callers-where-anyone-may-call.md)).
- Where operations have policies, `Authorization/Policies.cs` checks that the host declares the policies the spec names, without schemes of their own, takes no generated policy's name and, where one is needed, has a default scheme. `Map<Name>Api()` runs the check, and so does a startup filter that `Add<Name>Api()` registers, after the host has set up its pipeline, so that a host that maps the routes itself is checked too ([ADR 0133](decisions/0133-check-authorization-as-the-app-starts.md)). The checks of services and token settings run in `Map<Name>Api()` only ([ADR 0134](decisions/0134-leave-other-startup-checks-with-mapping.md)).
- Both styles: `Add<Name>Api()` calls `AddValidation()` from the generated assembly.
- Controllers: `Add<Name>Api()` calls `AddControllers()` and adds the generated assembly as an application part; `Map<Name>Api()` calls `MapControllers()`.
- When required configuration is missing, `Map<Name>Api()` fails and names the section.
- The [spike](../spikes/csharp-unions/README.md) host calls OpenAPI setup itself. It is not the target shape.

## Generated C# conventions

Every generated file starts with ([ADR 0031](decisions/0031-head-generated-files-with-a-notice.md)):

```csharp
// <auto-generated/>
// Generated by Sheridan.Typespec.Aspnet. Do not edit.
#nullable enable
```

Model and enum files also turn off warnings about using deprecated items. No license text is added: generated code belongs to the user.

| Topic | Rule |
|---|---|
| Target | `net11.0`, nullable enabled, implicit usings off, no warnings |
| Usings | Written explicitly; generated code does not rely on implicit usings |
| Namespaces | Root namespace, then that of the version for a versioned service, such as `Shop.V1` ([ADR 0020](decisions/0020-shape-service-interfaces-per-api-version.md)) |
| Names | See [naming](#naming). PascalCase types and members, camelCase parameters, `I<Group>Service` interfaces; C# keywords escaped with `@` |
| Version namespaces | From the version enum member names, made valid and PascalCase, and numbered where two would be equal without case |
| Reserved names | A result case is not named `Value` or after its union |
| Determinism | The same input gives byte-identical output, with a stable order and no timestamps |
| Line endings | LF |
| Docs | `@doc` becomes XML documentation. The generated project writes a documentation file and suppresses CS1591 for undocumented members |
| Models | Records with `required` init properties, not positional ([ADR 0032](decisions/0032-generate-models-as-records-with-init-properties.md)) |

## Scalars

`mapScalar` maps each built-in scalar to C# ([ADR 0046](decisions/0046-map-scalars-to-dotnet-types.md)). Encodings are applied with attributes naming converters in the generated `Serialization/Converters.cs`.

| TypeSpec | C# |
|---|---|
| `int8` to `uint64` | `sbyte`, `short`, `int`, `long`, `byte`, `ushort`, `uint`, `ulong` |
| `safeint`, `integer` | `long` |
| `float32`; `float`, `float64` | `float`; `double` |
| `decimal`, `decimal128`, `numeric` | `decimal` |
| `string`, `boolean`, `bytes`, `url` | `string`, `bool`, `byte[]`, `Uri` |
| `plainDate`, `plainTime` | `DateOnly`, `TimeOnly` |
| `utcDateTime`, `offsetDateTime` | `DateTimeOffset`, read and written as RFC 3339 with an offset; `utcDateTime` is written in UTC. Digits of a fraction beyond the seventh, which .NET cannot hold, are left out |
| `unixTimestamp32` | `DateTimeOffset`, sent as an `int32` of seconds since 1 January 1970 |
| `duration` | `TimeSpan`, as ISO 8601 text by default |

| Encoding | Written as |
|---|---|
| `rfc3339` | The default for date and time types |
| `rfc7231`, `unixTimestamp` | HTTP date text; whole seconds |
| `ISO8601`, `seconds`, `milliseconds` | Duration text, or a number; whole-number wire types round halves away from zero |
| `base64`, `base64url` | Text |
| Numbers and booleans as `string` | Quoted values |
| `ArrayEncoding.commaDelimited`, `spaceDelimited`, `pipeDelimited`, `newlineDelimited` | A list of text, string-enum or string-union items (not nullable) as one string, joined by a comma, space, pipe or newline. A parameter is split at the delimiter (header items are trimmed, and an exploded label or matrix path list keeps its own separator); a property is written by `DelimitedArrayConverter`. A newline cannot be sent in a header, and items of other types are refused ([ADR 0154](decisions/0154-generate-delimited-array-encodings.md)) |

Other combinations cannot be generated and are reported as errors, except on a body that is not a model. Years and months in an ISO 8601 duration are approximated, as `TimeSpan` has neither, and week durations such as `P1W` are rejected. Encodings also apply to array items and dictionary values; route, query, header and cookie values are read with the same converters. Where no property declares a value, as in a list sent as a whole body, the JSON settings hold converters for ISO 8601 durations and RFC 3339 dates ([ADR 0115](decisions/0115-convert-durations-and-dates-in-the-json-settings.md)).

A body that is not a model and has another encoding is bound and sent as `EncodedBody<T, TConverter, TWire>`, which reads and writes `T` with the converter; the handler gives your service `T` itself. `TWire` only tells the OpenAPI document the type on the wire, and the type has no component of its own ([ADR 0131](decisions/0131-hold-encoded-bodies-in-a-type-that-names-the-converter.md)). A body holding `uint8` arrays, at any depth, is also one, so that they are lists of numbers and not the Base64 text .NET writes; a JSON part, a line of JSON Lines, the data of an event and an XML response get the converter of their encoding, or that one, through settings of their own (`AdditionalJson.With<TConverter>`), as they are not bound as a body. A whole `uint8[]` body sent as neither JSON nor XML, such as `application/octet-stream`, is raw bytes. A `text/plain` body is read and written as a parameter or header is. Bytes in it are Base64 or Base64url text when the spec has an `@encode`, and otherwise raw. A body that is only bytes is also raw in every other content type, XML included, unless JSON is one of its types ([ADR 0132](decisions/0132-send-text-bytes-as-text-only-when-encoded.md)). An encoding that cannot be generated is reported as `body-encoding-not-applied`, and the values are sent as if it were not there.

## Models

Each model becomes a record in its own file.

| TypeSpec | C# |
|---|---|
| Required property | `required` init property |
| Optional property | Nullable init property |
| Optional property with a default | The type itself, with the default as its initial value |
| Literal type | The underlying type, preset to the literal |
| `T \| null` | `T?`, still required unless optional |
| Arrays | `T[]`, or `IEnumerable<T>` with `collection-type: enumerable` |
| `Record<T>` | `Dictionary<string, T>` |
| Deprecated | `[Obsolete]`, except on required properties, which get a comment |
| Optional without a value | Left out of the JSON |
| `...Record<unknown>` | A `[JsonExtensionData]` dictionary of `JsonElement` |
| `...Record<T>` | A typed `AdditionalProperties` dictionary ([ADR 0055](decisions/0055-hold-typed-additional-properties-behind-a-json-adapter.md)) |
| `unknown` | `JsonElement` |
| `extends` | Record inheritance; only records with no derived models are `sealed` |
| `never` properties | Left out |

Every property names its JSON name with `[JsonPropertyName]`. Encoded values work at any depth: a converter for the value is wrapped in one for each array or dictionary around it, and a `uint8` array in a property or dictionary is written as numbers rather than .NET's base64 (as a union case it is refused). A `null` additional property is refused unless the type allows it, as are `null` items of arrays and values of `Record<T>` properties ([ADR 0148](decisions/0148-refuse-null-held-values-with-validation.md)).

Typed additional properties are read and written through a second member, `__AdditionalJson`, which turns each value into JSON and back with the generated settings. A property a derived model redeclares overrides the base's, which is made `virtual`; what the base requires or marks obsolete, the override does too ([ADR 0057](decisions/0057-override-redeclared-properties-of-the-same-type.md)). A literal that narrows an enum or open-set property of the base keeps the base's type, so it overrides too ([ADR 0158](decisions/0158-read-nested-discriminators-with-a-converter.md)). Not generated, and reported as errors: a redeclared property with another C# type, encoding or JSON name, a derived model with additional properties of another type, and typed additional properties in a merge-patch body. A literal property is preset but accepts other values when read, and properties whose JSON names differ only by case work only with the JSON setup below.

## JSON setup

`Serialization/JsonSetup.cs` is the one place that sets how JSON is read and written. `AddGeneratedJson()` applies it to the HTTP options, which Minimal APIs and OpenAPI use, and to the MVC options for your own controllers. Generated controllers read and write with the HTTP options too ([ADR 0110](decisions/0110-write-controller-json-with-the-http-options.md)); `JsonSetup.Configure(options)` applies it elsewhere.

| Setting | Value |
|---|---|
| Property names | From `[JsonPropertyName]`, matched exactly ([ADR 0054](decisions/0054-read-json-names-exactly-and-ignore-unknown-ones.md)) |
| Unknown properties | Ignored |
| Numbers written as text | Refused ([ADR 0027](decisions/0027-read-json-numbers-strictly.md)) |
| `NaN` and infinity, also from a number too large | Refused once read, by the model holding them or where the value is read ([ADR 0200](decisions/0200-refuse-thousands-separators-nan-and-infinity.md)) |
| Discriminator position | Anywhere |

The infrastructure files declare their `using` directives inside the namespace, so a spec type named like a framework type does not hide it there.

String enums are read by a generated converter that takes only a declared name, exactly as written. ASP.NET Core cannot see those names, so a generated schema transformer lists them in the OpenAPI document, also for items of lists and dictionaries ([ADR 0080](decisions/0080-read-string-enums-with-a-generated-converter.md)). The schema an enum's uses share never lists `null`: a use that may be null says so itself ([ADR 0135](decisions/0135-allow-null-only-at-nullable-uses-of-an-enum.md)). A test compares property names and enum values with TypeSpec's own OpenAPI output.

## Validation

Constraints become attributes on model properties, defined in the generated `Validation/Attributes.cs` ([ADR 0053](decisions/0053-generate-our-own-validation-attributes.md)).

| TypeSpec | Attribute | Notes |
|---|---|---|
| `@minLength`, `@maxLength` | `TextLength` | Counts Unicode characters |
| `@pattern` | `Pattern` | Found anywhere unless anchored; uses the .NET regular expression engine. The long name of a Unicode category, as in `\p{Letter}`, is written as .NET knows it, `\p{L}` |
| `@format("uuid")`, `@format("email")` | `Uuid`, `Email` | Other formats are not checked |
| `@minValue`, `@maxValue` and the exclusive forms | `NumberRange` | Limits stay exact |
| `@minItems`, `@maxItems` | `ItemCount` | |
| A required string, `bytes`, `url`, array, dictionary or model that the spec does not let be `null` | `Required`, allowing empty values | JSON can send null. One typed `T \| null` only has to be sent |
| An optional one with a default, or a string literal, that the spec does not let be `null` | `NoNulls(Depth = 0)` | It may be left out, but `null` would replace the default |

In both styles `Add<Name>Api()` calls `AddValidation()`, parameters carry the same attributes, and one problem names everything a request breaks ([ADR 0129](decisions/0129-run-hand-checks-in-aspnet-validation.md)). A list parameter carries `SentItemCount`, which counts its items as they were sent. Cookies and bodies read by hand have no parameter to carry an attribute: a class in the endpoint class or controller, derived from `RequestChecks`, reads and checks them while validation runs, and the handler or action checks them again as it reads them.

What a list, dictionary or union holds is checked by the same attributes on the property or parameter holding it, given a `Depth`: the number of lists and dictionaries to go through ([ADR 0141](decisions/0141-check-held-constraints-with-attributes.md)). Its error is listed under that property or parameter, and names at most ten places, as in `At: Tags[1].` In a union, an attribute judges only values of its kind, and of its type for numbers. ASP.NET Core's validation goes into models, lists and unions, so `ModelsWithin` checks the models it does not reach, in a dictionary or in a list of lists. It skips a property JSON ignores, so a model with typed additional properties implements a generated `I<Model>AdditionalValues`, which declares them again with their attributes.

A `NoNulls` attribute refuses a `null` item or value, by depth, where the spec allows none and C# could hold one. A depth that cases of a union disagree on is not checked, nor is what a type holding itself holds again. A merge patch keeps the `null` that removes a value from a dictionary, except within a list. Additional properties refuse a `null` of their own as the JSON is read ([ADR 0148](decisions/0148-refuse-null-held-values-with-validation.md)).

The default value of a property is not checked against its constraints. A constraint that cannot be checked, such as a date range, a pattern .NET cannot run or would read otherwise (one with `\p{Emoji}` or another property that is neither a category nor a block .NET documents, with a letter escape that JavaScript gives no meaning, as `\A`, or with a range ending in a class, as in `[a-\d]`), an item count in a union with several cases that are lists, or what a type holding itself holds again, reports a warning. `Validator.TryValidateObject` needs `validateAllProperties: true` to check more than required properties, and does not look inside nested models. Merge-patch properties are checked only when sent.

## Request and response shapes

Bodies follow TypeSpec lifecycle visibility, so a read-only property cannot be posted. A model that loses properties for a request gets its own record, named for the phase: `WidgetCreate`, `WidgetUpdate`, `WidgetCreateOrUpdate`, `WidgetDelete` or `WidgetQuery`. The response shape keeps the model's name. A request body left with no property at all is optional, as is the `Content-Type` header declared beside an optional body.

A merge-patch body (`MergePatchUpdate<T>`) records whether each property was sent ([ADR 0051](decisions/0051-track-presence-in-merge-patch-models.md)):

| Property type | Meaning |
|---|---|
| `Optional<T>` | Absent, or set to a value; `null` is refused |
| `OptionalNullable<T>` | Absent, set, or cleared with `null` |

A union or `@discriminator` hierarchy whose models lose properties is copied whole, as `PetCreate` with `DogCreate` and `CatCreate` ([ADR 0058](decisions/0058-copy-unions-and-hierarchies-for-requests.md)). A copy of a union must still be able to tell its cases apart. A derived model cannot hide a property that its base shows. TypeSpec patches only the base of a `@discriminator` hierarchy, so each model deriving from it is declared again as a patch of its own, with the patch of its base as its base ([ADR 0160](decisions/0160-build-the-derived-patches-of-a-discriminated-model.md)). A list of the discriminated base inside a patch is replaced whole, and TypeSpec copies the base for it without the models deriving from it, so each of those is copied as well, as `DogMergePatchUpdateReplaceOnly`, with what a create shows; one that holds a model or a union of models, and a list of a derived model, are reported as errors ([ADR 0170](decisions/0170-read-lists-and-describe-patches-of-a-discriminated-model.md)). A property of such a model that holds a model, and a derived model used by another way than through its base, such as a case of a `@discriminated` union, are reported as errors.

## Enums and unions

| TypeSpec | C# |
|---|---|
| Enum of strings, or a union of string literals | `enum` written as the spec's values; anything else is refused, including numbers, other casing and comma-separated names. |
| Enum or literals of whole numbers | `enum : long`; undeclared numbers are refused |
| `"a" \| "b" \| string` | A record struct with known values that accepts any string |
| Union of two or more cases holding unions or enums, all strings or all whole numbers | As if every value were written in it, each once ([ADR 0114](decisions/0114-flatten-unions-of-values.md)) |
| Union of types that differ in JSON, such as `string \| int32` | A C# `union` |
| Union of models | A C# `union` with a classifier that recognizes each model by a required property only it has. Models with none, or all of them when one takes any property, are told apart by shape: the first, with more properties first, that has every property it requires and none it does not declare ([ADR 0159](decisions/0159-read-unions-by-the-kind-of-value-and-structure.md)) |
| Union of literals and types, or of float literals | A C# `union` of the type of each literal, one case for several of a type; a literal is not checked when read |
| Union with one whole number case and one fractional | A C# `union` whose classifier reads a whole number that fits as the whole case, any other number as the fractional one |
| `@discriminated` union | A C# `union` with a converter for its envelope |
| `@discriminator` models | `[JsonPolymorphic]` on the base, which is abstract; each derived record names itself ([ADR 0028](decisions/0028-generate-classifiers-for-ambiguous-unions.md)). A model that none derives from, a template not counting, and that declares or inherits the discriminator, is an ordinary record ([ADR 0117](decisions/0117-read-a-lone-discriminated-model-as-a-plain-one.md)). With more than one discriminator in a hierarchy, each of those models has a nested converter that picks the derived model by its discriminator, and each model writes its values itself ([ADR 0158](decisions/0158-read-nested-discriminators-with-a-converter.md)) |

A parameter typed as a record or model is read as pairs of names and values (`a,1,b,2`; exploded `a=1,b=2`, separated as its style says, and in the query one name for each pair), and the value is built by generated code from the pairs. An exploded path-style list, record or model takes the rest of the route with a catch-all, which ASP.NET Core ranks below a route of single segments. A record's values and a model's properties (read by wire name) are checked on the value built, and the names of a query are matched ignoring case. An exploded query leaves out what the operation reads otherwise: its other query parameters, and the API keys a caller may sign in with, except one whose name a property of the model has. An operation has one exploded query record or model at most, and an exploded label record or model of values that hold a `.` is refused. OpenAPI says their style and explode: `form` for the query and `simple` for an exploded simple or path-style path ([ADR 0155](decisions/0155-bind-records-and-models-in-parameters.md)).

ASP.NET Core leaves out a cookie holding a bare comma. Every cookie an operation declares is read by a generated helper that refuses such a cookie with 400, instead of letting it count as not sent ([ADR 0149](decisions/0149-refuse-every-declared-cookie-holding-a-comma.md)). A comma sent as `%2C` is read. A cookie that signs a caller in is not a declared parameter, and is read as before.

The generated JSON setup lets the discriminator appear in any position. A payload without a discriminator for an abstract base throws `NotSupportedException` rather than `JsonException`; both servers answer it with 400.

Not generated, and reported as errors: empty or mixed enums, unions with two cases of one kind of JSON value (a whole and a fractional number apart) or that need a converter, open sets of numbers, default union variants, and discriminated models without a value.

## Naming

`assignNames` chooses names from the model alone, so they are the same on every run ([ADR 0042](decisions/0042-name-template-instances-by-concatenation.md) to [0045](decisions/0045-name-inline-types-from-their-use.md)).

| Case | Name |
|---|---|
| Declared type | Its name in PascalCase, in the root namespace plus any namespaces below the service |
| `Page<Widget>` | `PageWidget`; `@friendlyName` overrides |
| Inline type | From where it is first used, such as `WidgetsCreateRequest` |
| Body shape of a model or union | Its name, with the request phase or `Body` when the full type is generated too |
| Property named like its type | `...Property` |
| Several services | One solution, with a namespace per service; `project-name` is required |
| No service namespace | `ServiceProject`, with a warning |
| Names still clashing, ignoring case | Numbered, with a `name-collision` warning |
| A type named like a namespace (those of the scaffolded host included, such as `<project>.Api`), part of the root namespace or a common .NET type | `...Model`, with a warning. The host's do not count with `scaffold-host` off, so use `@friendlyName("ApiModel")` to keep the name after turning it off |
| A namespace part named like part of the root | `...Types` |
| A property named like a record member, such as `Equals` | `...Property` |
| A property redeclared from a base model | The base's name, as it overrides it |
| A name over 200 bytes | Shortened with a hash, with a warning |
| A file or folder name Windows reserves, such as `Con.cs` | `Con_.cs`, `Aux_/` |
| A namespace `Obj` or `Bin` below the root, whose folder the SDK leaves out or builds into | The folder is `Obj_/`; the namespace keeps its name |

Enum members and union variants take their own names in PascalCase, numbered with a `name-collision` warning where two would be equal.

| Service item | Name |
|---|---|
| Interface | `I<Group>Service`, where the group is a TypeSpec interface, or the namespace of operations declared outside one ([ADR 0062](decisions/0062-name-interfaces-for-loose-operations-after-their-namespace.md)). An interface for the namespace `A.B` is declared in `A`. `@friendlyName` names a group or operation |
| Method | The operation's name with `Async` |
| Result | `<Group><Operation>Result` |
| Parameter | The input's name in camelCase; the body takes its declared name, or `body` |
| Result case | The status, such as `Ok`, `NotFound`, `ClientError` for 400 to 499, or `Default`; when one status has several contents, the body's type is added, then `With<Headers>` if still shared |
| Case member | `StatusCode`, `Body`, then headers by name; a header named like one of these gets `Header` |

A name already taken is numbered, with a `name-collision` warning. Types in the spec choose their names first.

## Service contract

- One interface per TypeSpec interface that has operations; asynchronous methods with `CancellationToken` last.
- Inputs are plain parameters: path, query, header and cookie values in the order of the spec, then the body ([ADR 0061](decisions/0061-pass-operation-inputs-as-plain-parameters.md)). An optional input is nullable, unless the spec gives it a default, which binding supplies.
- Each operation returns a union with one nested case per response ([ADR 0019](decisions/0019-nest-case-types-in-result-unions.md)).
- A stream is an `IAsyncEnumerable<T>` that a service is given, for JSON Lines in a request, or gives, in a result case ([ADR 0021](decisions/0021-carry-streams-in-a-result-case.md), [ADR 0177](decisions/0177-stream-json-lines-and-server-sent-events-as-sequences.md)). The events of a `@typespec/sse` stream are a generated union, `<Group><Operation>Event`, with a writer that sends each as an event, each with an optional `Id` and `Retry` ([ADR 0179](decisions/0179-carry-event-id-and-retry-and-describe-events-in-the-document.md)), and a stream ends when its client disconnects, which cancels the service's enumeration. The document describes the events with an `itemSchema`. The values of the lines of a request are not checked against their constraints, as the checks available are not safe for Native AOT.
- Interfaces and results do not depend on HTTP result types.
- A case is a record holding what the response has: the status for a range or default response, the body, and the headers, with optional headers last. Responses that differ only in content type share a case.
- A file body is a generated `FileContent`, which holds a stream ([ADR 0108](decisions/0108-stream-file-bodies.md)). The parts of a multipart body are a generated record, read from the form of the request ([ADR 0176](decisions/0176-read-multipart-bodies-from-the-form-into-a-record.md)). Streams are an `IAsyncEnumerable<T>`.

With `aot: true`, the generated project also holds `Serialization/GeneratedJsonContext.cs`, a `JsonSerializerContext` that names every type read or written as JSON, and sets `EnableRequestDelegateGenerator`; a new host sets `PublishAot`; and `style: controllers` is refused ([ADR 0175](decisions/0175-support-native-aot-for-minimal-api-output.md)). The context names types with the same name apart. The generated code reads and writes JSON through `JsonValues`, which asks the options for type information, and the problem writer, the typed results (`Responses.JsonBodyHttpResult<T>`), the union and discriminator converters, `Optional<T>`, `EncodedBody<…>` and the readers of parameters all use it, so that none uses reflection; `Validation/ModelsKept.cs` keeps the properties of the models for the checks of what lists, dictionaries and unions hold; and the generated project sets `IsAotCompatible`, so a use of reflection that Native AOT cannot follow fails a build with `-warnaserror`.

With `service-style: handlers`, each operation is named as a service of its own: an interface `I<Group><Operation>Handler` with the one method `HandleAsync`, the same result union, and a route class or controller for it ([ADR 0173](decisions/0173-generate-a-handler-interface-for-each-operation.md)).

### Stubs

Each interface gets a class in the host project, such as `Services/WidgetsService.cs`, in a folder for each namespace below the root. It is written only when that file is missing, and never with `scaffold-host` off. If you move or rename it, the next compile writes it again, and the build fails if both then declare the class.

- A method throws `NotImplementedException`.
- With `mocks` on, a method of a stub written then returns the first success case, or a `default` response that is not an error. An operation with neither still throws.
- Mock data is C# object code ([ADR 0068](decisions/0068-write-mock-data-as-csharp-code.md)). It comes from `@opExample`, then `@example` on the property or type, and is otherwise made up. The success case an example fits is returned. A malformed date, time, duration or URL is replaced, and example values of undeclared additional properties are left out.
- Made-up data sets required values only and holds one item in each collection. Each model is written once, in a method of the class that holds it. A type is not held inside itself: an optional value is left out and a collection left empty.
- Where a required value cannot be made, as in a model that must contain itself, the method throws `NotImplementedException`.
- Made-up data aims to meet lengths (up to 1,000 characters), whole-number lower limits, item counts (up to 10) and the `uuid` and `email` formats. It does not meet patterns or every other constraint, and nothing checks it.

### Registration

The scaffolded `Program.cs` registers each stub, and each validator stub, for each request (`AddScoped`). The file is written once, so add a line yourself for a service or validator added later ([ADR 0033](decisions/0033-register-services-in-program-cs.md)).

`Map<Name>Api()` asks `IServiceProviderIsService` about every interface and throws, listing a registration line for each missing one. The line names the stub or, with `scaffold-host` off, a `Your<Group>Service` placeholder that includes any namespace below the root. A stub whose full name a generated type has gets the suffix `Stub`. A line naming a deprecated interface warns unless warnings are turned off around it. It does not build the services: .NET's scope and build validation, on by default in Development, check their dependencies. A container without `IServiceProviderIsService` is not checked.

### Request context

A service reaches its request through `IRequestContext`, asked for in its constructor ([ADR 0064](decisions/0064-reach-the-request-through-an-injected-context.md)). It gives the user, the headers, the trace identifier, method, path, path and query, and client address, and adds response headers. The interface uses no ASP.NET Core type, so a test can fake it. `Requests/HttpRequestContext.cs` implements it, and `AddRequestContext()` registers it for each request. Both files are written when the spec has operations. `IResourceAuthorizer`, in `IRequestContext.cs` and registered beside it, evaluates a policy of the host against a resource the service has loaded, through `IAuthorizationService` ([ADR 0172](decisions/0172-authorize-against-a-loaded-object-with-an-injected-authorizer.md)).

## Routes

Both styles read routes with the shared code in `render/shared/routes.ts`, from the operation's URI template, and start each with the path the service's servers share, warning when they share none ([ADR 0083](decisions/0083-start-routes-with-the-server-path.md)). In the `minimal` style each group gets a class `<Group>Endpoints`, whose extension maps a route group under the segments its routes share, with a named static handler for each operation ([ADR 0072](decisions/0072-group-endpoints-by-interface.md)). Endpoint classes are named after every interface and result, so they change no other name. A handler binds the inputs, calls the service, and switches over its result into typed results ([ADR 0074](decisions/0074-answer-with-aspnet-result-types.md)), setting declared headers, and choosing among the several content types one body declares by the request's `Accept` header ([ADR 0164](decisions/0164-send-the-content-type-the-request-accepts.md)), with the generated `Responses/Results.cs`.

In the `controllers` style each group gets a class `<Group>Controller`, named in the same way, whose actions take the service from its constructor, route with attributes and switch over its result into action results ([ADR 0087](decisions/0087-return-iactionresult-from-controller-actions.md)). `render/shared/responses.ts` decides what each case sends, for both styles. A route parameter MVC reserves, such as `action`, is renamed with a leading `_`.

`render/shared/binding.ts` decides how each input is read, for both styles; values .NET would read differently are bound as text and read by the generated `Requests/Parameters.cs` with the JSON converters ([ADR 0073](decisions/0073-read-inputs-strictly.md)).

A file body is not bound: the handler or action gives the service the request body, and answers a file with a generated result that copies its stream ([ADR 0108](decisions/0108-stream-file-bodies.md)). `@maxRequestBodySize` becomes request size limit metadata.

A body sent only as XML is written by `BodyFormats.WriteXml` from the JSON of the value and its shape, named and laid out as the decorators of `@typespec/xml` say ([ADR 0161](decisions/0161-name-and-lay-out-xml-by-the-xml-decorators.md)). Bodies that may be form data or XML are still bound as JSON: `render/shared/body-formats.ts` writes `Requests/BodyFormats.cs`, which holds the shape of each such body, and wraps the endpoint, or filters the action, to turn the request into JSON first ([ADR 0085](decisions/0085-read-form-and-xml-bodies-as-json.md)).

A body that is a `@discriminated` union in an envelope is JSON unless the spec names its content type: the model replaces the content types TypeSpec infers from the cases ([ADR 0123](decisions/0123-send-enveloped-unions-as-json.md)).

Operations sharing a verb and route need a fixed query or header value, or distinct content types of a required body, that tell each pair apart. A generated matcher policy, `Routing/RequestSelector.cs`, which reads attributes from controller actions, leaves only the operations a request meets ([ADR 0071](decisions/0071-dispatch-shared-routes-with-a-matcher-policy.md)). Routes compare without case or parameter names, and mixed segments by the text they start and end with. Each operation told apart by content type offers ASP.NET Core every type of its set, as it takes `+json` types for JSON.

## OpenAPI

A versioned API has one document for each version, which its route groups or controllers name ([ADR 0106](decisions/0106-copy-every-type-and-document-for-each-version.md)).

The document declares each scheme of `@useAuth` and the ways to sign in to each operation, following `@typespec/openapi3`: a document transformer adds the schemes of that document's version, and each operation names the ones it needs. Services sharing a document share a scheme of one name, with the scopes of all; `scheme-documented-once` warns where their declarations differ. Operations sharing a route have one entry, whose sign-in is that of one of them. An operation whose spec declares nothing lists nothing, though the server requires a signed-in caller. Policies, roles and claims are not described.

The transformers also say what C# types do not: `@operationId`, the type and format of a header or query value sent with an encoding, query defaults, formats of small and decimal numbers and of encoded items, the values of encoded bodies, and `binary` for bytes outside JSON and for raw bytes sent as text.

What the spec says of the API as a whole (`@service`, `@info`, `@externalDocs`, `@tagMetadata`, `@extension`) is written by a document transformer, the external docs and extensions of an operation by the operation transformer, and the `@summary` of a model as its title ([ADR 0195](decisions/0195-say-what-the-spec-says-of-the-api-in-the-served-document.md)).

ASP.NET Core describes the cases of a union without schema transformers, and the first use of a type makes its component, so the generated transformer builds each case itself, for an optional union too.

It sees only a converter for a `@discriminated` union. `render/shared/document-unions.ts` writes the union and its cases into the transformer, which lists a schema for each case as `oneOf` and stops where a union holds itself. ASP.NET Core makes the components from those, and a document transformer then adds the discriminator and its mapping ([ADR 0122](decisions/0122-describe-discriminated-unions-with-the-transformer.md)).

It cannot describe a C# union that holds itself through a model, so `recursive-union` refuses one while a document is served ([ADR 0121](decisions/0121-refuse-a-union-that-holds-itself-when-documented.md)).

`render/shared/documentation.ts` names each operation and describes what its handler or action does not show. Endpoints are given it by calls, and controller actions by a convention on each controller, beside their `[ProducesResponseType]` attributes ([ADR 0091](decisions/0091-describe-controllers-with-a-convention.md)). The generated `Documentation/OpenApi.cs` applies it, and adds constraints and encodings to schemas ([ADR 0077](decisions/0077-describe-operations-with-metadata-and-a-transformer.md)). `test/dotnet/openapi.Tests` compares the served document with `@typespec/openapi3` in both styles.

## HTTP mapping

`Use<Name>Api()` adds the exception handler outside development, status code pages and a middleware that turns binding failures into problems. A filter on the API's route group turns status code pages off once a request is bound, and a generated resource filter does so for each controller, so declared responses keep their bodies ([ADR 0076](decisions/0076-answer-failures-with-problem-details.md)) while a `401` or `403`, answered before either, gets a problem ([ADR 0103](decisions/0103-guard-every-generated-route.md)).

ASP.NET Core writes a problem only for a request whose `Accept` header allows JSON. `Add<Name>Api()` therefore registers a writer of problems, nested in `<Name>ApiExtensions`, for the problems of generated endpoints alone, so that those are always `application/problem+json` ([ADR 0138](decisions/0138-send-problems-as-json-whatever-accept-says.md)). It knows such an endpoint by metadata: `GeneratedRoute`, which each endpoint class adds to its routes, or an attribute of each generated controller. Where the exception handler has set the endpoint aside, it asks which it was. The writer leaves a problem to any other writer that can write it, except MVC's, whose format follows the host's output formatters. A `404`, `405` or `415` of routing has no generated endpoint, so it is written as ASP.NET Core writes it ([ADR 0151](decisions/0151-leave-the-problems-of-routing-as-they-are.md)).

![A request is bound and validated by generated code (invalid input gets a 400 problem details response), which calls your service. The service returns one case of a result union, and a generated switch turns it into an HTTP response](images/request-flow.png)

- Invalid input returns 400 with problem details.
- An operation that takes a form refuses a request from another origin with a 403 problem, judged by `Sec-Fetch-Site` and `Origin`, as does a `POST` another site can send without a form when the request holds any cookie ([ADR 0150](decisions/0150-refuse-cross-site-posts-that-hold-a-cookie.md)), and another operation with a cookie API key when the request holds that cookie. Minimal API endpoints have their handler wrapped, and controller actions an authorization filter, so that it runs after authorization, before the body is read and wherever middleware sits. `Requests/CrossSiteRequests.cs` holds the check, its settings and a startup filter that refuses a listed origin that is none ([ADR 0140](decisions/0140-refuse-cross-site-requests-to-forms-and-cookie-keys.md)).
- Every switch over a result has a `null` arm that throws.
- Minimal API handlers of operations with more than six responses nest `Results<>` ([ADR 0023](decisions/0023-nest-results-beyond-six-responses.md)).
- JSON numbers are read strictly ([ADR 0027](decisions/0027-read-json-numbers-strictly.md)).
- JSON setup (number handling, converters, classifiers) is applied to the HTTP JSON options, which generated endpoints, controllers and OpenAPI use, and to the MVC JSON options for your own controllers.
- Ambiguous unions use `JsonPolymorphic` or a generated classifier ([ADR 0028](decisions/0028-generate-classifiers-for-ambiguous-unions.md)).
- Validation attributes sit on properties. Positional record parameters are not used for models, because controllers reject attributes targeted at their properties. `[ValidatableType]` is never emitted.
- A missing `required` member fails while reading JSON, before validation runs. Both styles report it with the same problem details body.
- Controllers read JSON bodies with a generated binder and validate with `AddValidation()` in a filter, so that both styles reject the same input with the same body ([ADR 0090](decisions/0090-bind-and-validate-controllers-as-minimal-apis-do.md)). Each controller with a body declares its types to the validation generator in a method that is never called.
- Controller actions with a multipart body keep MVC from reading the form, so that both styles answer one that cannot be read alike ([ADR 0196](decisions/0196-read-multipart-forms-in-the-action-not-in-mvc.md)).
- Controllers read route, query and header values with a generated model binder, so that both styles accept the same text ([ADR 0088](decisions/0088-read-controller-values-with-a-generated-binder.md)).

## Regeneration

1. The emitter lists the files it generates in `.sheridan-typespec-aspnet-manifest.json` in the folder it writes them to.
2. Before changing anything, a compile checks each place it is to write. Where something is that does not start with the generated notice, cannot be read, or is reached through a link inside that folder, it reports `file-not-generated` and writes and deletes nothing. The manifest itself is not checked, as its name is the emitter's ([ADR 0145](decisions/0145-never-overwrite-files-the-emitter-did-not-write.md)).
3. On the next compile it deletes the listed files it no longer produces, and folders left empty. A file is deleted only when it can be read, still starts with the generated notice, and neither it nor a folder above it in the project is a link; otherwise it is left, with a warning. A manifest that cannot be read, or that names a path outside the folder, deletes nothing ([ADR 0066](decisions/0066-delete-only-listed-files-that-are-still-generated.md)).
4. Deletion happens before writing, so a file renamed only in letter case survives, and the new manifest is written before the files, so an interrupted compile leaves none unlisted.
5. A spec with errors changes nothing, and nor does a dry run.
6. A host file is written only when it does not exist. It is never changed or deleted, so one you delete is created again.

Not covered: files written before the manifest existed, the old output after `emitter-output-dir` or `generated-folder` changes ([ADR 0144](decisions/0144-leave-the-old-output-when-the-layout-changes.md)), and the old generated project, solution and host after the project name changes. Delete those yourself. A new service interface gets a new stub file; existing stubs are not changed, so a new operation of an existing interface must be added to its stub by hand.

## Testing

| Layer | How |
|---|---|
| Collectors and naming | Vitest, on the model |
| Rendering | Vitest, with file snapshots |
| Generated C# | Every sample is compiled with warnings as errors, locally before a push ([ADR 0191](decisions/0191-skip-ci-for-the-owners-pull-requests.md)) and by the release workflow, with its stubs both with and without mocks, and its scaffolded host is started in Development, except where the spec needs the host to bring something first |
| Behaviour of models | .NET tests in `test/dotnet/` read, write and validate them |
| Behaviour of servers | The HTTP tests of each sample run against both styles; the `widgets` sample is tested through its scaffolded host, with its HTTPS rules |
