---
status: accepted
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Write mock data as C# object code

## Context and Problem Statement

With `mocks` on, stubs return sample data in a file the developer owns. How is the data written?

## Considered Options

* C# object code
* JSON text read at run time

## Decision Outcome

Chosen option: "C# object code", because the compiler checks it and it is easy to edit.

### Consequences

* Neutral, because every sample is compiled with mocks in CI.
* Bad, because the emitter must write a value for every kind of type, and a stub throws where a required value cannot be written.

### Confirmation

`test/stubs.test.ts` and `test/dotnet/examples.Tests` cover it. Added by [issue 21](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/21).

## Pros and Cons of the Options

### C# object code

* Good, because mistakes stop the build.
* Good, because it is pleasant to edit.
* Bad, because it is more emitter code.

### JSON text read at run time

* Good, because it is short and works for every type.
* Bad, because mistakes show only at run time.

## More Information

The owner chose this on 2026-11-28.
