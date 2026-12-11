---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Name the merge-patch wrappers in the JSON context, and check Native AOT by operating system

## Context and Problem Statement

[ADR 0175](0175-support-native-aot-for-minimal-api-output.md) left two things for [issue 325](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/325). First, a merge-patch model holds its properties as `Optional<T>` or `OptionalNullable<T>`. The context did not list these, and the source generator reaches them and names their type information by the simple names of their arguments. Merge patches of two types of one name, in two namespaces or versions, failed with `SYSLIB1031` (`OptionalPartMergePatchUpdate`). Second, the native samples were checked on macOS arm64 only.

## Considered Options

* List each wrapper a merge-patch model holds in the context, with a name of its own
* Name the type information of the arguments only, and hope the generator names the wrappers apart
* Write the wrappers' converters so that the generator does not reach them
* For the systems: run the native samples on pull requests; or only in the release workflow; or also in a workflow run on request

## Decision Outcome

Chosen options: list each wrapper in the context, and run the native samples on Linux in the release workflow (as before) and on every system in a workflow run on request.

Each property of a merge-patch model adds `Optional<T>`, or `OptionalNullable<T>` when it can be cleared, to the context, named by its namespace like every other type of the spec, so two names cannot clash. `samples/aot` has two models named `Part` in two namespaces, each with a merge patch, and the native binary is checked reading and refusing both.

The release workflow runs `npm run compile:samples` on `ubuntu-latest`, which publishes the `aot` sample and starts the native binaries, so Linux is checked before every release from the next one; no release has run it yet. `.github/workflows/native.yml` is run on request (`workflow_dispatch`) and publishes the native samples on Ubuntu, Windows and macOS. It stays out of pull requests, as [ADR 0111](0111-run-the-samples-locally-not-in-pull-request-ci.md) decided. Windows and Linux could not be run from the machine of this change, which has macOS arm64 only. The workflow's first run, on 2026-12-11 after the change merged, passed on Ubuntu, Windows and macOS.

### Consequences

* Good, because merge patches of types of one name publish and run natively.
* Good, because a fault found on Linux or Windows is found on request, not only at a release.
* Neutral, because the change itself could not check Windows or Linux before merging, but the first run of the workflow did, and passed.

### Confirmation

`samples/aot` publishes natively and `compile:samples` checks its answers for both merge patches. `test/aot.test.ts` checks that the context lists the wrappers.

## Pros and Cons of the Options

### List the wrappers in the context

* Good, because it names every type the generator reaches, as the rest of the context does.
* Bad, because the context grows by one entry per property of a merge patch.

### Name only the arguments

* Bad, because the generator names a wrapper by the simple names of its arguments, which is where the clash came from.

### Avoid reaching the wrappers

* Bad, because it changes the converters, which have no other fault, and the generator's choices are not ours to rely on.

### Native samples on pull requests

* Bad, because [ADR 0111](0111-run-the-samples-locally-not-in-pull-request-ci.md) took the samples out of pull requests for their time, and a native publish is slower.

### Only in the release workflow

* Good, because it adds nothing to run.
* Bad, because Windows would never be checked, and a fault would wait for a release.
