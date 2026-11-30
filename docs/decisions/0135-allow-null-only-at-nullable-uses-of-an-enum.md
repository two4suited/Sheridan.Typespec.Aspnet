---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Allow null only at the nullable uses of an enum

## Context and Problem Statement

ASP.NET Core shares one OpenAPI schema per enum. [ADR 0080](0080-read-string-enums-with-a-generated-converter.md) listed `null` in it when a nullable use was described, and accepted that every other use then seemed to allow `null` too ([issue 248](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/248)). How does the served document allow `null` at the nullable uses only?

## Considered Options

* Keep `null` out of the shared schema, and say it at each use that may be null
* A second schema for the nullable uses of an enum
* Write the enum's schema in place at every use

## Decision Outcome

Chosen option: "Keep `null` out of the shared schema, and say it at each use that may be null", because each use then says what it allows, and the enum keeps one schema, as `@typespec/openapi3` writes it.

This supersedes the consequence of ADR 0080 that uses of an enum which may not be `null` are shown as allowing it. The rest of ADR 0080 stands.

* The schema of a string enum lists its names only.
* An item of a list or dictionary that may be null is `oneOf` `null` and the enum's schema.
* A merge-patch property that can be cleared lists `null` in its own schema.
* ASP.NET Core already describes a nullable property as `oneOf` `null` and the schema.

### Consequences

* Good, because the document no longer depends on which use of an enum is described first.
* Good, because lists and dictionaries of nullable enums say so themselves, in both styles.
* Bad, because a client generated from the document may get other types than before.
* Neutral, because ASP.NET Core shows every optional property as allowing `null`, whatever its type. This does not change.
* Neutral, because a parameter or header is not shown as allowing `null`, as it cannot carry one.

### Confirmation

`test/dotnet/openapi.Tests` checks, in the served document of both styles, which uses of an enum allow `null`.

## Pros and Cons of the Options

### A second schema for the nullable uses of an enum

* Good, because each use refers to a schema that says all of it.
* Bad, because a generated client gets two types for one enum, which `@typespec/openapi3` does not declare.

### Write the enum's schema in place at every use

* Good, because no use can change another.
* Bad, because a generated client loses the name of the enum.

## More Information

The owner decided to fix issue 248. The agent chose how.
