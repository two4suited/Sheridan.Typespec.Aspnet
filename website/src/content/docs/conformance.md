---
title: Conformance
description: Which of the TypeSpec HTTP specs scenarios generated servers pass.
---

The [HTTP specs](https://github.com/microsoft/typespec/tree/main/packages/http-specs) are TypeSpec's shared test scenarios. Each is a spec with the requests a client sends and the responses it expects. Version `0.1.0-alpha.47` of them is tested here.

## Result

| Style | Specs generated | Scenarios passed |
|---|---:|---:|
| Minimal API | 67 of 67 | 745 of 818 |
| Controllers | 67 of 67 | 745 of 818 |

Both styles fail the same scenarios. 818 scenarios are in a spec that generates.

## What the test shows

For each spec, the generated server runs with stand-in services that answer each call with the response the scenario expects, read into the generated types. Spector, TypeSpec's test tool, then makes the calls and checks each status, header and body.

- It shows that routes are found, requests are accepted and responses are written as expected.
- It does not check what your service receives, which Spector's server test does not check either.
- Credentials are judged by stand-ins that refuse only those a scenario calls invalid.

## Failing scenarios

[`test/conformance/expected.json`](https://github.com/two4suited/Sheridan.Typespec.Aspnet/blob/main/test/conformance/expected.json) names every one. Each has one of three causes.

### Faults

None known. The faults found have been fixed.

### Differences kept

These [stay as they are](/decisions/0116-keep-some-answers-the-http-specs-do-not-expect/) by choice.

| Scenarios | The server | The scenario expects |
|---|---|---|
| `authentication/api-key`, `authentication/http/custom` and `authentication/oauth2`: invalid or missing credentials | `401` | `403` |
| `payload/content-negotiation`: an `Accept` header naming none of a response's content types | `404` | `400` |
| `type/enum/fixed`: an unknown value of a fixed enum | `400` | `500` |
| `encode/datetime`: a date and time in a response header | `2022-08-26T18:38:00Z` | `2022-08-26T18:38:00.000Z` |
| `server/versions/versioned`: a version that no parameter typed as the version enum sends | Routes [start with the version](/versioning/) | Routes without it |
| `streaming/jsonl` and `streaming/sse`: `receive`, `named`, `retrieve` and `without-envelope` | Compact JSON, and a newline after the last line of JSON Lines | The bytes of the scenario's own mock, as `{"desc": "one"}`, with a space, and no last newline. Spector compares them as they are |
| `streaming/sse`: `id`, `invalid-id`, `retry`, `invalid-retry` and `reconnect` | Compact JSON in the data, as in the row above, and for `invalid-retry` no retry, as a `retry` is a `TimeSpan` that cannot hold `not-a-number` ([ADR 0179](/decisions/0179-carry-event-id-and-retry-and-describe-events-in-the-document/)) | The bytes of the scenario's mock |
| `type/property/optionality`: `getDefault` of an optional literal property | The literal, as a literal is preset | `{}` |
| `payload/json-merge-patch`: `null` for a property of a hand-written patch model that does not allow it | `400` | `null` accepted. Write the body as `MergePatchUpdate<T>`, or add `\| null` |

### Limits of the test

| Scenarios | Limit |
|---|---|
| `payload/media-type`: `sendAsText` | Spector's server test sends `application/json` in place of `text/plain` |
| `payload/head`: a response header | The stand-in service matches headers to values by name, and cannot for this one |
| `encode/boolean`: `"TRUE"` or `"fAlSe"` | These test what a client accepts. A service cannot return such a value |
| `payload/xml`: every `get`, and `payload/pageable`: `XmlPagination`, `link`, `linkString`, `nestedLink`, `AlternateInitialVerb`, and the `ContinuationToken` scenarios with a response header | The stand-in service builds each response from the JSON of a scenario, so it cannot from XML. The `link` scenarios and `AlternateInitialVerb` follow a link to a route no operation declares, and the two `ContinuationToken` scenarios expect a `foo` response header that the spec does not declare. The XML written is checked by the tests of the `results` sample |
| `type/model/inheritance/enum-discriminator`, and `getMissingDiscriminator` and `getWrongDiscriminator` of `single-discriminator` and `nested-discriminator` | These test what a client accepts, as above |

## Run it

From a copy of this repository, after `npm run build`:

```bash
npm run conformance:serve
```

The report is written to `tsp-output/conformance/report.md`. CI runs `npm run conformance`, which only generates. Every spec is also served after a merge to `main` that could affect the outcome, by `.github/workflows/samples.yml` ([ADR 0189](/decisions/0189-run-the-samples-after-a-merge/)), and at each release.
