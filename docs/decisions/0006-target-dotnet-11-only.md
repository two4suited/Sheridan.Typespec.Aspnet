---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Target .NET 11 only

## Context and Problem Statement

Which .NET version should the generated server code target? .NET 10 is the long-term support release and .NET 11 the newer standard-term release. .NET 8 and 9 are out of support.

## Decision Drivers

* Language and framework features available to generated code
* Support window
* Size of the test matrix

## Considered Options

* .NET 11 only
* .NET 10 by default, with a .NET 11 option
* .NET 10 only

## Decision Outcome

Chosen option: ".NET 11 only", because the owner chose it.

### Consequences

* Good, because generated code can rely on C# 15 unions.
* Neutral, because support ends 2028-11-14, the same date listed for .NET 10.
* Bad, because a .NET 10 target is deferred to the backlog ([issue 56](https://github.com/two4suited/openapi.gen.serverside/issues/56)).

### Confirmation

CI compiles generated output with the .NET 11 SDK ([issue 4](https://github.com/two4suited/openapi.gen.serverside/issues/4)).

## Pros and Cons of the Options

### .NET 11 only

* Good, because C# 15 features such as unions are available.
* Good, because there is one target to test.
* Bad, because users on .NET 10 LTS cannot use the output.

### .NET 10 by default, with a .NET 11 option

* Good, because it covers the long-term support release.
* Bad, because there are two targets to test, and .NET 10 lacks C# 15.

### .NET 10 only

* Good, because it is long-term support with one target.
* Bad, because newer features are unavailable.

## More Information

[.NET support policy](https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core)

The owner chose from the options offered. The agent drafted the context, drivers, pros and cons.
