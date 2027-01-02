# Architecture decision records

Records follow [MADR](https://adr.github.io/madr/) and are named `NNNN-title-with-dashes.md`.

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-publish-as-typespec-aspnet.md) | Publish the emitter as `typespec-aspnet` | superseded by 0060 |
| [0002](0002-use-aspnet-decorator-namespace.md) | Declare our decorators in the `AspNet` namespace | accepted |
| [0003](0003-license-under-mit.md) | License the project under MIT | accepted |
| [0004](0004-derive-csharp-names-from-service-namespace.md) | Derive default C# names from the service namespace | accepted |
| [0005](0005-build-a-new-emitter.md) | Build a new emitter | accepted |
| [0006](0006-target-dotnet-11-only.md) | Target .NET 11 only | accepted |
| [0007](0007-offer-minimal-api-and-controllers.md) | Generate Minimal API or controllers, chosen by option | accepted |
| [0008](0008-one-service-interface-per-group.md) | Generate one service interface per TypeSpec interface | accepted |
| [0009](0009-use-union-types-for-service-results.md) | Return C# union types from service methods | accepted |
| [0010](0010-separate-generated-and-host-projects.md) | Separate generated code from developer code by project | accepted |
| [0011](0011-add-authorization-decorators.md) | Add decorators for roles, policies, claims and scopes | accepted |
| [0012](0012-require-four-advanced-features-for-1-0.md) | Require versioning, pagination, files and streaming for 1.0 | superseded by 0109 |
| [0013](0013-review-pull-requests-with-opus.md) | Review pull requests with Claude Opus before merging | accepted |
| [0014](0014-release-from-tags-without-registry-publishing.md) | Create GitHub releases from tags, without publishing packages | superseded by 0069 |
| [0015](0015-build-the-documentation-site-with-astro.md) | Build the documentation site with Astro | accepted |
| [0016](0016-pin-alloy-to-the-emitter-framework-version.md) | Hold Alloy to the version the emitter framework supports | superseded by 0047 |
| [0017](0017-keep-the-emitter-package-at-the-repository-root.md) | Keep the emitter package at the repository root | accepted |
| [0018](0018-delete-branches-after-merge.md) | Delete branches after their pull request merges | accepted |
| [0019](0019-nest-case-types-in-result-unions.md) | Nest case types inside their result union | accepted |
| [0020](0020-shape-service-interfaces-per-api-version.md) | Generate service interfaces and models per API version | accepted |
| [0021](0021-carry-streams-in-a-result-case.md) | Carry a streaming response in a result union case | accepted |
| [0022](0022-declare-unions-with-an-own-alloy-component.md) | Declare unions with our own Alloy component | superseded by 0047 |
| [0023](0023-nest-results-beyond-six-responses.md) | Nest `Results<>` when an operation has more than six responses | accepted |
| [0024](0024-run-pull-request-reviews-from-sessions.md) | Run pull request reviews from agent sessions | accepted |
| [0025](0025-attach-the-packed-emitter-to-releases.md) | Attach the packed emitter to each release | accepted |
| [0026](0026-build-the-documentation-site-without-hosting.md) | Build the documentation site without hosting it yet | superseded by [0118](0118-deploy-the-site-to-github-pages.md) |
| [0027](0027-read-json-numbers-strictly.md) | Read JSON numbers strictly | accepted |
| [0028](0028-generate-classifiers-for-ambiguous-unions.md) | Generate classifiers for unions JSON cannot tell apart | accepted |
| [0029](0029-render-both-styles-from-one-intermediate-model.md) | Render both styles from one intermediate model | accepted |
| [0030](0030-write-the-host-project-to-its-own-folder.md) | Write the host project to its own folder | accepted |
| [0031](0031-head-generated-files-with-a-notice.md) | Head generated files with a generated notice and no license | accepted |
| [0032](0032-generate-models-as-records-with-init-properties.md) | Generate models as records with init properties | accepted |
| [0033](0033-register-services-in-program-cs.md) | Register service implementations in Program.cs | accepted |
| [0034](0034-choose-emitter-option-defaults.md) | Choose the emitter option defaults | accepted |
| [0035](0035-version-releases-semantically.md) | Version releases semantically | superseded by 0059 |
| [0036](0036-resolve-review-findings-before-merge.md) | Resolve review findings before merging | accepted |
| [0037](0037-generate-site-pages-from-repository-documents.md) | Generate documentation site pages from repository documents | accepted |
| [0038](0038-update-documentation-with-every-feature.md) | Update the documentation with every new feature | superseded by 0048 |
| [0039](0039-style-the-site-after-the-typespec-docs.md) | Style the documentation site after the TypeSpec docs | superseded by 0199 |
| [0040](0040-let-the-agent-decide-when-to-release-alphas.md) | Let the agent decide when to release alphas | superseded by 0049 |
| [0041](0041-draw-diagrams-from-a-script-as-png.md) | Draw documentation diagrams from a script as PNG files | accepted |
| [0042](0042-name-template-instances-by-concatenation.md) | Name template instances by concatenation | accepted |
| [0043](0043-generate-one-solution-for-several-services.md) | Generate one solution for several services | accepted |
| [0044](0044-default-to-serviceproject-without-a-namespace.md) | Name the project ServiceProject when there is no service namespace | accepted |
| [0045](0045-name-inline-types-from-their-use.md) | Name inline types from where they are used | accepted |
| [0046](0046-map-scalars-to-dotnet-types.md) | Map TypeSpec scalars to .NET types | accepted |
| [0047](0047-write-csharp-as-text.md) | Write C# as text | accepted |
| [0048](0048-update-documentation-per-issue-and-per-milestone.md) | Update documentation with each issue, and check it after each milestone | accepted |
| [0049](0049-release-an-alpha-after-each-issue.md) | Release an alpha after each issue that changes the emitter | superseded by 0102 |
| [0050](0050-record-reviews-as-a-summary-and-tables.md) | Record reviews as a summary and tables | superseded by 0052 |
| [0051](0051-track-presence-in-merge-patch-models.md) | Track presence in merge-patch models with wrapper types | accepted |
| [0052](0052-post-review-findings-with-their-solutions.md) | Post review findings on the pull request with their solutions | accepted |
| [0053](0053-generate-our-own-validation-attributes.md) | Generate our own validation attributes | accepted |
| [0054](0054-read-json-names-exactly-and-ignore-unknown-ones.md) | Read JSON property names exactly and ignore unknown ones | accepted |
| [0055](0055-hold-typed-additional-properties-behind-a-json-adapter.md) | Hold typed additional properties behind a JSON adapter | accepted |
| [0056](0056-warn-about-constraints-on-held-values.md) | Warn about constraints on held values | superseded by 0141 |
| [0057](0057-override-redeclared-properties-of-the-same-type.md) | Override redeclared properties of the same type | accepted |
| [0058](0058-copy-unions-and-hierarchies-for-requests.md) | Copy unions and hierarchies for requests | accepted |
| [0059](0059-release-each-milestone-as-a-minor-version.md) | Release each milestone as a minor version | superseded by 0147 |
| [0060](0060-rename-the-project-to-sheridan-typespec-aspnet.md) | Rename the project to Sheridan.Typespec.Aspnet | accepted |
| [0061](0061-pass-operation-inputs-as-plain-parameters.md) | Pass operation inputs as plain parameters | accepted |
| [0062](0062-name-interfaces-for-loose-operations-after-their-namespace.md) | Name interfaces for loose operations after their namespace | accepted |
| [0063](0063-name-result-unions-and-their-cases.md) | Name result unions and their cases | accepted |
| [0064](0064-reach-the-request-through-an-injected-context.md) | Reach the request through an injected context | accepted |
| [0065](0065-scaffold-a-host-that-need-not-change.md) | Scaffold a host that need not change | accepted |
| [0066](0066-delete-only-listed-files-that-are-still-generated.md) | Delete only listed files that are still generated | accepted |
| [0067](0067-report-unimplemented-operations-by-throwing.md) | Report unimplemented operations by throwing | accepted |
| [0068](0068-write-mock-data-as-csharp-code.md) | Write mock data as C# object code | accepted |
| [0069](0069-publish-releases-to-npm.md) | Publish releases to npm from the release workflow | accepted |
| [0070](0070-keep-pipelines-free-of-warnings.md) | Keep pipelines free of warnings | accepted (issue 109 part superseded by 0156) |
| [0071](0071-dispatch-shared-routes-with-a-matcher-policy.md) | Dispatch shared routes by content type and fixed values | accepted |
| [0072](0072-group-endpoints-by-interface.md) | Map each interface as a route group with its own class | accepted |
| [0073](0073-read-inputs-strictly.md) | Read path, query, header and cookie values as the spec writes them | accepted, partly superseded by 0200 |
| [0074](0074-answer-with-aspnet-result-types.md) | Answer each result case with an ASP.NET Core result type | accepted |
| [0075](0075-validate-with-aspnet-and-check-lists-in-handlers.md) | Validate with ASP.NET Core, and check lists and cookies in handlers | superseded by 0129 |
| [0076](0076-answer-failures-with-problem-details.md) | Answer failures the spec does not declare with problem details | accepted |
| [0077](0077-describe-operations-with-metadata-and-a-transformer.md) | Describe operations to OpenAPI with metadata and a transformer | accepted |
| [0078](0078-make-handlers-public-for-tests.md) | Make Minimal API handlers public so that they can be tested | accepted |
| [0079](0079-test-against-an-adapted-swagger-petstore.md) | Test against a hand-adapted copy of the Swagger Petstore | accepted |
| [0080](0080-read-string-enums-with-a-generated-converter.md) | Read string enums with a generated converter | accepted, partly superseded by [0135](0135-allow-null-only-at-nullable-uses-of-an-enum.md) |
| [0081](0081-finish-the-pre-1-0-backlog-before-controllers.md) | Finish the pre-1.0 backlog before controllers | accepted |
| [0082](0082-review-with-a-slim-agent.md) | Review pull requests with a slim reviewer agent | accepted |
| [0083](0083-start-routes-with-the-server-path.md) | Start routes with the server path | accepted |
| [0084](0084-merge-without-waiting-for-checks.md) | Merge without waiting for checks that are still running | accepted, partly superseded by 0191 |
| [0085](0085-read-form-and-xml-bodies-as-json.md) | Read form and XML request bodies as JSON | superseded in part by [0140](0140-refuse-cross-site-requests-to-forms-and-cookie-keys.md) |
| [0086](0086-run-samples-side-by-side.md) | Run the samples side by side | superseded by [0111](0111-run-the-samples-locally-not-in-pull-request-ci.md) |
| [0087](0087-return-iactionresult-from-controller-actions.md) | Return IActionResult from controller actions | accepted |
| [0088](0088-read-controller-values-with-a-generated-binder.md) | Read controller values with a generated binder | accepted |
| [0089](0089-name-content-types-on-each-result.md) | Name content types on each result, not with Produces | accepted |
| [0090](0090-bind-and-validate-controllers-as-minimal-apis-do.md) | Bind bodies and validate in controllers as Minimal APIs do | accepted |
| [0091](0091-describe-controllers-with-a-convention.md) | Describe controllers to OpenAPI with a convention | accepted |
| [0092](0092-allow-any-value-within-a-decorator.md) | Allow any value within an authorization decorator, and require every decorator | accepted |
| [0093](0093-add-requirements-down-the-hierarchy.md) | Add authorization requirements together from parent to child | accepted |
| [0094](0094-enforce-oauth2-scopes-of-use-auth.md) | Enforce the scopes that useAuth lists | accepted |
| [0095](0095-require-sign-in-by-default.md) | Require sign-in for operations unless the spec allows anonymous calls | accepted |
| [0096](0096-warn-that-requirements-are-not-enforced-yet.md) | Warn that declared requirements are not enforced yet | superseded by 0103 |
| [0097](0097-fail-startup-without-an-authentication-scheme.md) | Fail at startup when sign-in is required and no scheme is registered | accepted |
| [0098](0098-configure-jwt-bearer-from-the-frameworks-sections.md) | Configure JWT bearer schemes from ASP.NET Core's own sections | accepted |
| [0099](0099-judge-keys-and-passwords-with-a-validator-per-scheme.md) | Judge keys and passwords with a validator for each scheme | superseded in part by [0140](0140-refuse-cross-site-requests-to-forms-and-cookie-keys.md) |
| [0100](0100-refuse-sign-in-combinations-that-cannot-be-asked.md) | Refuse ways to sign in that cannot be asked of a caller | accepted |
| [0101](0101-judge-each-operation-with-one-generated-policy.md) | Judge each operation with one generated policy | accepted |
| [0102](0102-release-alphas-only-when-asked.md) | Release alphas only when the owner asks | accepted |
| [0103](0103-guard-every-generated-route.md) | Guard every generated route, and say so where anyone may call | accepted |
| [0104](0104-say-when-inheritance-opens-an-operation.md) | Say when inheritance opens an operation | accepted |
| [0105](0105-send-versions-as-the-spec-declares-or-in-the-path.md) | Send the version as the spec declares, or in the path | accepted |
| [0106](0106-copy-every-type-and-document-for-each-version.md) | Copy every type and write a document for each version | accepted |
| [0107](0107-build-page-links-from-the-request.md) | Build page links from the request | accepted |
| [0108](0108-stream-file-bodies.md) | Stream file bodies, and limit their size with a decorator | accepted |
| [0109](0109-move-multipart-and-streaming-after-1-0.md) | Move multipart requests and streaming after 1.0 | accepted |
| [0110](0110-write-controller-json-with-the-http-options.md) | Write controller JSON with the HTTP JSON options | accepted |
| [0111](0111-run-the-samples-locally-not-in-pull-request-ci.md) | Run the samples locally, not in CI | accepted, partly superseded by 0191 |
| [0112](0112-warn-of-operations-outside-the-service.md) | Warn of operations outside the service | accepted |
| [0113](0113-test-conformance-with-spector.md) | Test conformance with Spector, outside pull request CI | accepted, partly superseded by 0191 |
| [0114](0114-flatten-unions-of-values.md) | Write the values of nested unions and enums in the union that holds them | accepted |
| [0115](0115-convert-durations-and-dates-in-the-json-settings.md) | Convert durations and dates in the JSON settings | accepted |
| [0116](0116-keep-some-answers-the-http-specs-do-not-expect.md) | Keep some answers the HTTP specs do not expect | accepted |
| [0117](0117-read-a-lone-discriminated-model-as-a-plain-one.md) | Generate a discriminated model that none derives from as a plain one | accepted |
| [0118](0118-deploy-the-site-to-github-pages.md) | Deploy the documentation site to GitHub Pages | accepted |
| [0119](0119-read-operation-ids-from-the-openapi-library.md) | Read operation ids from the OpenAPI library when it is installed | accepted |
| [0120](0120-restore-changed-sample-projects.md) | Restore a sample's scaffolded projects that lost their reference | accepted |
| [0121](0121-refuse-a-union-that-holds-itself-when-documented.md) | Refuse a union that holds itself when a document is served | accepted |
| [0122](0122-describe-discriminated-unions-with-the-transformer.md) | Describe `@discriminated` unions with the generated transformer | accepted |
| [0123](0123-send-enveloped-unions-as-json.md) | Send a `@discriminated` union in an envelope as JSON | accepted |
| [0124](0124-promise-compatibility-from-1-0.md) | Promise compatibility from 1.0 | accepted |
| [0125](0125-update-dependencies-with-dependabot.md) | Update dependencies with Dependabot | accepted, partly superseded by 0183 |
| [0126](0126-keep-the-changelog-as-release-notes.md) | Keep the changelog as release notes | accepted |
| [0127](0127-skip-v0-6-0.md) | Release M6 as part of 1.0, without a `v0.6.0` | accepted |
| [0128](0128-keep-test-package-versions-in-one-file.md) | Keep the versions of the test packages in one file | accepted |
| [0129](0129-run-hand-checks-in-aspnet-validation.md) | Run the checks of unbound values within ASP.NET Core's validation | accepted, partly superseded by [0138](0138-send-problems-as-json-whatever-accept-says.md) |
| [0130](0130-refuse-an-enum-cookie-holding-a-comma.md) | Refuse an enum cookie holding a comma | superseded by 0149 |
| [0131](0131-hold-encoded-bodies-in-a-type-that-names-the-converter.md) | Hold encoded bodies in a type that names the converter | accepted |
| [0132](0132-send-text-bytes-as-text-only-when-encoded.md) | Send bytes in a text body as text only when they are encoded | accepted |
| [0133](0133-check-authorization-as-the-app-starts.md) | Check authorization as the app starts, however routes are mapped | accepted |
| [0134](0134-leave-other-startup-checks-with-mapping.md) | Leave the service and token setting checks with `Map<Name>Api()` | accepted |
| [0135](0135-allow-null-only-at-nullable-uses-of-an-enum.md) | Allow null only at the nullable uses of an enum | accepted |
| [0136](0136-let-a-host-separate-the-authentication-of-a-service.md) | Let a host separate the authentication of a service | accepted |
| [0137](0137-deprecate-skip-format.md) | Deprecate the `skip-format` option | accepted |
| [0138](0138-send-problems-as-json-whatever-accept-says.md) | Send the problems of generated endpoints as JSON whatever `Accept` says | accepted |
| [0139](0139-enforce-https-in-new-hosts.md) | Enforce HTTPS in new hosts outside development | accepted |
| [0140](0140-refuse-cross-site-requests-to-forms-and-cookie-keys.md) | Refuse cross-site requests to form operations and cookie keys | superseded in part by [0150](0150-refuse-cross-site-posts-that-hold-a-cookie.md) |
| [0141](0141-check-held-constraints-with-attributes.md) | Check held constraints with attributes on what holds the values | accepted |
| [0142](0142-write-generated-code-into-an-existing-project.md) | Write generated code into an existing project with two options | accepted |
| [0143](0143-refuse-a-scaffolded-host-without-a-generated-project.md) | Refuse a scaffolded host without a generated project | accepted |
| [0144](0144-leave-the-old-output-when-the-layout-changes.md) | Leave the old output when the layout changes | accepted |
| [0145](0145-never-overwrite-files-the-emitter-did-not-write.md) | Never overwrite files the emitter did not write | accepted |
| [0146](0146-label-unplanned-issues-instead-of-a-backlog-milestone.md) | Label unplanned issues instead of using a Backlog milestone | accepted |
| [0147](0147-plan-releases-with-version-labels.md) | Plan releases with version labels | accepted, partly superseded by 0187 |
| [0148](0148-refuse-null-held-values-with-validation.md) | Refuse null list items and dictionary values with validation | accepted |
| [0149](0149-refuse-every-declared-cookie-holding-a-comma.md) | Refuse every declared cookie holding a comma | accepted |
| [0150](0150-refuse-cross-site-posts-that-hold-a-cookie.md) | Refuse cross-site POSTs that hold a cookie | accepted |
| [0151](0151-leave-the-problems-of-routing-as-they-are.md) | Leave the problems of routing as ASP.NET Core writes them | accepted |
| [0152](0152-judge-other-http-schemes-with-a-validator.md) | Judge other HTTP authentication schemes with a validator | accepted |
| [0153](0153-bind-label-and-matrix-path-parameters.md) | Bind label and matrix path parameters | accepted |
| [0154](0154-generate-delimited-array-encodings.md) | Generate delimited array encodings | accepted |
| [0155](0155-bind-records-and-models-in-parameters.md) | Bind records and models in parameters | accepted |
| [0156](0156-triage-the-issues-planned-for-no-version.md) | Triage the issues planned for no version | accepted |
| [0157](0157-plan-v1-5-0-around-model-and-body-shapes.md) | Plan v1.5.0 around model and body shapes | accepted |
| [0158](0158-read-nested-discriminators-with-a-converter.md) | Read nested discriminators with a converter | accepted |
| [0159](0159-read-unions-by-the-kind-of-value-and-structure.md) | Read unions by the kind of value and structure | accepted |
| [0160](0160-build-the-derived-patches-of-a-discriminated-model.md) | Build the derived patches of a discriminated model | accepted |
| [0161](0161-name-and-lay-out-xml-by-the-xml-decorators.md) | Name and lay out XML as the XML decorators say, in requests and responses | accepted |
| [0162](0162-report-each-warning-once-for-its-place-in-the-spec.md) | Report each warning once for its place in the spec | accepted |
| [0163](0163-keep-the-plain-404-for-an-unknown-version.md) | Keep the plain 404 for an unknown version | accepted |
| [0164](0164-send-the-content-type-the-request-accepts.md) | Send the content type the request accepts | accepted |
| [0165](0165-keep-the-differences-the-mvc-host-brings-to-controllers.md) | Keep the differences the MVC host brings to controllers | accepted |
| [0166](0166-keep-the-structural-differences-of-the-served-openapi-document.md) | Keep the structural differences of the served OpenAPI document | accepted |
| [0167](0167-protect-main-with-a-ruleset.md) | Protect main with a ruleset | accepted |
| [0168](0168-do-the-pull-request-workflow-without-asking.md) | Do the pull request workflow without asking | accepted, partly superseded by 0187 |
| [0169](0169-add-skills-from-sheridan-skills.md) | Add skills from Sheridan.Skills | accepted |
| [0170](0170-read-lists-and-describe-patches-of-a-discriminated-model.md) | Read lists and describe patches of a discriminated model | accepted |
| [0171](0171-pin-the-cryptography-package-of-the-jwt-bearer-reference.md) | Pin the cryptography package of the JWT bearer reference | accepted |
| [0172](0172-authorize-against-a-loaded-object-with-an-injected-authorizer.md) | Authorize against a loaded object with an injected authorizer | accepted |
| [0173](0173-generate-a-handler-interface-for-each-operation.md) | Generate a handler interface for each operation | accepted |
| [0174](0174-stay-on-net-11-and-csharp-15-only.md) | Stay on .NET 11 and C# 15 only | accepted |
| [0175](0175-support-native-aot-for-minimal-api-output.md) | Support Native AOT for Minimal API output | accepted |
| [0176](0176-read-multipart-bodies-from-the-form-into-a-record.md) | Read multipart bodies from the form into a record | accepted, partly superseded by 0180 |
| [0177](0177-stream-json-lines-and-server-sent-events-as-sequences.md) | Stream JSON Lines and server-sent events as sequences | accepted |
| [0178](0178-name-merge-patch-wrappers-and-check-native-aot-by-system.md) | Name the merge-patch wrappers in the JSON context, and check Native AOT by operating system | accepted |
| [0179](0179-carry-event-id-and-retry-and-describe-events-in-the-document.md) | Carry the id and retry of an event, describe events in the document, and leave the values of lines unchecked | accepted |
| [0180](0180-check-the-values-of-multipart-parts-and-record-what-the-form-cannot-read.md) | Check the values of multipart parts and record what the form cannot read | accepted, partly superseded by 0196 |
| [0181](0181-pin-microsoft-bcl-cryptography-in-the-test-projects.md) | Pin Microsoft.Bcl.Cryptography in the test projects | accepted |
| [0182](0182-pin-the-compiler-at-the-patched-1-18-release.md) | Pin the compiler at the patched 1.18 release | superseded by 0183 |
| [0183](0183-test-with-typespec-1-19-and-update-its-packages-together.md) | Test with TypeSpec 1.19 and update its packages together by hand | accepted |
| [0184](0184-triage-issues-with-a-shared-skill.md) | Triage issues with a skill shared by every repository | accepted, partly superseded by 0186 |
| [0185](0185-order-issues-with-now-next-and-later.md) | Order issues with now, next and later | accepted, partly superseded by 0186 |
| [0186](0186-plan-versions-in-triage.md) | Plan issues for a version during triage | accepted, partly superseded by 0187 and 0193 |
| [0187](0187-release-planned-versions-without-approval.md) | Release planned versions without asking the owner | accepted |
| [0188](0188-sign-in-callers-where-anyone-may-call.md) | Sign in callers who send credentials where anyone may call | accepted |
| [0189](0189-run-the-samples-after-a-merge.md) | Run the samples after a merge, outside pull request CI | superseded by 0191 |
| [0190](0190-comment-on-issues-while-working-on-them.md) | Comment on issues while working on them | accepted |
| [0191](0191-skip-ci-for-the-owners-pull-requests.md) | Run the owner's checks locally, not on GitHub Actions | accepted |
| [0192](0192-let-the-served-document-allow-null-on-optional-properties.md) | Let the served document allow null on optional properties | accepted |
| [0193](0193-move-a-shipped-version-label-set-by-hand.md) | Move a shipped version label even when set by hand | accepted |
| [0194](0194-give-a-new-host-launch-settings-and-a-gitignore.md) | Give a new host launch settings and a .gitignore | accepted |
| [0195](0195-say-what-the-spec-says-of-the-api-in-the-served-document.md) | Say what the spec says of the API in the served document | accepted |
| [0196](0196-read-multipart-forms-in-the-action-not-in-mvc.md) | Keep MVC from reading multipart forms | accepted |
| [0197](0197-keep-secrets-out-of-what-a-record-prints.md) | Keep secrets out of what a record prints | accepted |
| [0198](0198-say-why-a-request-cannot-be-read.md) | Say why a request cannot be read | accepted |
| [0199](0199-colour-the-site-ink-and-amber.md) | Colour the documentation site ink and amber | accepted |
| [0200](0200-refuse-thousands-separators-nan-and-infinity.md) | Refuse thousands separators, NaN and infinity in numbers | accepted |
