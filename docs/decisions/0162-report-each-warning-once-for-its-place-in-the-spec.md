---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Report each warning once for its place in the spec

## Context and Problem Statement

In a versioned service every type and operation is copied for each version ([ADR 0106](0106-copy-every-type-and-document-for-each-version.md)), so a warning about one could repeat for each copy ([issue 249](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/249)). Some warnings were already reported once for each place; others, about defaults, parameters, bodies and routes, were not. How should repeats be prevented?

## Considered Options

* Report every diagnostic of the library once for each place and wording, in one function
* Guard each warning where it is reported
* Keep the repetition

## Decision Outcome

Chosen option: "Report every diagnostic of the library once for each place and wording, in one function", because a spec author should see one warning for one place, and a guard at each site would be forgotten by the next warning.

`reportDiagnostic` in `src/lib.ts` remembers, for each program, the code, message, arguments and source position of what it reported, and skips a repeat. A diagnostic without a source position is always reported. Copying the types stays as ADR 0106 decided; this removes that record's consequence that a warning may be reported once for each version.

### Consequences

* Good, because every present and future warning is reported once for its place.
* Good, because no site needs its own guard.
* Bad, because two different faults with the same wording at one position are shown once.

### Confirmation

`test/models-render.test.ts` compiles specs of several versions with a default, a query constraint and a query type that cannot be handled, and expects one warning each.

## Pros and Cons of the Options

### Guard each warning where it is reported

* Good, because each site chooses what counts as a repeat.
* Bad, because it was done for some warnings only, and the rest repeated.

### Keep the repetition

* Bad, because the same warning is shown once for each version.

## More Information

The owner chose to report each warning once on 2026-12-11. Part of [issue 249](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/249); the unknown version is [ADR 0163](0163-keep-the-plain-404-for-an-unknown-version.md).
