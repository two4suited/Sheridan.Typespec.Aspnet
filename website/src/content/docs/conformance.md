---
title: Conformance
description: Which of the TypeSpec HTTP specs scenarios generated servers pass.
---

The [HTTP specs](https://github.com/microsoft/typespec/tree/main/packages/http-specs) are TypeSpec's shared test scenarios. Each is a spec with the requests a client sends and the responses it expects. Version `0.1.0-alpha.46` of them is tested here.

## Result

| Style | Specs generated | Scenarios passed |
|---|---:|---:|
| Minimal API | 51 of 67 | 394 of 818 |
| Controllers | 51 of 67 | 394 of 818 |

Both styles fail the same scenarios. 423 scenarios are in a spec that generates.

## What the test shows

For each spec, the generated server runs with stand-in services that answer each call with the response the scenario expects, read into the generated types. Spector, TypeSpec's test tool, then makes the calls and checks each status, header and body.

- It shows that routes are found, requests are accepted and responses are written as expected.
- It does not check what your service receives, which Spector's server test does not check either.
- Credentials are judged by stand-ins that refuse only those a scenario calls invalid.

## Cannot be generated

The emitter reports an [error](/diagnostics/) for these specs, so none of their scenarios run.

| Reason | Specs |
|---|---|
| Multipart bodies | `payload/multipart` |
| Streams | `streaming/jsonl`, `streaming/sse` |
| Delimited array encodings | `encode/array`, `parameters/collection-format` |
| Label and matrix path parameters | `routes` |
| XML responses and `@typespec/xml` decorators | `payload/pageable`, `payload/xml` |
| Unions that cannot be told apart, or mix kinds of value | `type/property/additional-properties`, `type/property/optionality`, `type/property/value-types`, `type/union`, `versioning/removed` |
| Some inheritance | `type/model/inheritance/nested-discriminator`, `type/union/discriminated/extends` |
| Custom HTTP authentication | `authentication/http/custom` |

## Failing scenarios

[`test/conformance/expected.json`](https://github.com/two4suited/Sheridan.Typespec.Aspnet/blob/main/test/conformance/expected.json) names every one. Each has one of three causes.

### Faults

| Scenarios | Fault |
|---|---|
| `encode/bytes`: a whole body of base64url bytes | The encoding is not applied: such a request is refused with `400`, and a response is written as base64 ([issue 169](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/169)) |
| `type/model/inheritance/single-discriminator`: a discriminated model with no derived models | It is generated as abstract, so the server cannot read it ([issue 170](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/170)) |
| `type/model/visibility`: `getModel` and `headModel` | A body whose model keeps no properties in a query is still required, so a call without one is refused with `400` |

### Differences kept

These are [proposed to stay](/decisions/0116-keep-some-answers-the-http-specs-do-not-expect/) as they are.

| Scenarios | The server | The scenario expects |
|---|---|---|
| `authentication/api-key` and `authentication/oauth2`: invalid or missing credentials | `401` | `403` |
| `payload/content-negotiation`: an `Accept` header naming none of a response's content types | `404` | `400` |
| `type/enum/fixed`: an unknown value of a fixed enum | `400` | `500` |
| `encode/datetime`: a date and time in a response header | `2022-08-26T18:38:00Z` | `2022-08-26T18:38:00.000Z` |
| `server/versions/versioned`: a version that no parameter typed as the version enum sends | Routes [start with the version](/versioning/) | Routes without it |
| `payload/json-merge-patch`: `null` for a property of a hand-written patch model that does not allow it | `400` | `null` accepted. Write the body as `MergePatchUpdate<T>`, or add `\| null` |

### Limits of the test

| Scenarios | Limit |
|---|---|
| `payload/media-type`: `sendAsText` | Spector's server test sends `application/json` in place of `text/plain` |
| `type/model/visibility`: `putReadOnlyModel` | The scenario expects `{}`, and the test sends no body |
| `payload/head`: a response header | The stand-in service matches headers to values by name, and cannot for this one |
| `encode/boolean`: `"TRUE"` or `"fAlSe"` | These test what a client accepts. A service cannot return such a value |
| `type/model/inheritance/enum-discriminator`, and `getMissingDiscriminator` and `getWrongDiscriminator` of `single-discriminator` | These test what a client accepts, as above |

## Run it

From a copy of this repository, after `npm run build`:

```bash
npm run conformance:serve
```

The report is written to `tsp-output/conformance/report.md`. CI runs `npm run conformance`, which only generates, and a release also serves every spec.
