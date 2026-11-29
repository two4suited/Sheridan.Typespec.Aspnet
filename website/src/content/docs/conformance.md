---
title: Conformance
description: Which of the TypeSpec HTTP specs scenarios generated servers pass.
---

The [HTTP specs](https://github.com/microsoft/typespec/tree/main/packages/http-specs) are TypeSpec's shared test scenarios. Each is a spec with the requests a client sends and the responses it expects. Version `0.1.0-alpha.46` of them is tested here.

## Result

| Style | Specs generated | Scenarios passed |
|---|---:|---:|
| Minimal API | 51 of 67 | 283 of 818 |
| Controllers | 51 of 67 | 283 of 818 |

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

## Does not build

| Spec | Why |
|---|---|
| `special-words` | A parameter named `await` produces C# that does not compile |

## Failing scenarios

[`test/conformance/expected.json`](https://github.com/two4suited/Sheridan.Typespec.Aspnet/blob/main/test/conformance/expected.json) names every one. Where the cause is known:

| Scenarios | Cause |
|---|---|
| Durations in an array or dictionary | An ISO 8601 duration sent to the server is refused with `400`. Writing them is not tested, as the test cannot read them either |
| Dates and times in an array or dictionary | Written with `+00:00` where the scenario expects `Z` |
| An invalid API key, or an OAuth2 request with no token | Answered with `401`, where the scenario expects `403` |
| An `Accept` header naming none of a response's content types | Answered with `404`, where the scenario expects `400` |
| Booleans written as `"TRUE"` or `"fAlSe"` | These test what a client accepts. A generated service cannot return such a value |
| An unknown value of a fixed enum | Refused with `400`, where the scenario expects `500` |
| A response with a missing or unknown discriminator | These test what a client accepts. A generated service cannot return such a value |

The causes of the others, in `encode/bytes`, `encode/datetime`, `payload/head`, `payload/json-merge-patch`, `payload/media-type`, `server/versions/versioned`, `type/model/inheritance/single-discriminator` and `type/model/visibility`, have not been worked out. Some may be limits of the test rather than of the server.

## Run it

From a copy of this repository, after `npm run build`:

```bash
npm run conformance:serve
```

The report is written to `tsp-output/conformance/report.md`. CI runs `npm run conformance`, which only generates, and a release also serves every spec.
