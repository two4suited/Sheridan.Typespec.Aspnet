---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Name template instances by concatenation

## Context and Problem Statement

How is a template used with a type, such as `Page<Widget>`, named in C#?

## Considered Options

* Concatenated, such as `PageWidget`
* C# generics, such as `Page<Widget>`

## Decision Outcome

Chosen option: "Concatenated, such as `PageWidget`", because the owner chose it.

### Consequences

* Good, because `@friendlyName` can override any name.

### Confirmation

`test/naming.test.ts` and `test/options.test.ts` check it. Added by [issue 9](https://github.com/two4suited/openapi.gen.serverside/issues/9).

## Pros and Cons of the Options

### Concatenated, such as `PageWidget`

* Good, because it matches TypeSpec's OpenAPI output and works for every template shape.
* Bad, because similar records are repeated.

### C# generics, such as `Page<Widget>`

* Good, because there is less code.
* Bad, because templates that change shape per type cannot be generic.

## More Information

The owner chose from the options offered. The agent drafted the context, pros and cons.
