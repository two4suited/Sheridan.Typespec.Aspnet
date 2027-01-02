---
status: accepted
date: 2027-01-02
decision-makers: Brian Sheridan
---

# Refuse thousands separators, NaN and infinity in numbers

## Context and Problem Statement

[ADR 0073](0073-read-inputs-strictly.md) left numbers of the route, query and headers to ASP.NET Core, which reads "1,5" as 15 for `float`, `double` and `decimal` ([issue 440](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/440)), and takes `NaN` for floating point. System.Text.Json also reads a number too large for a `float` or `double`, such as `1e400`, as infinity, and the text `"NaN"` for a number written as text. JSON cannot hold these, so a response that sends one back fails with `500` ([issue 441](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/441)). Where are they refused?

## Considered Options

For the route, query and headers:

* Check the text as sent, before ASP.NET Core binds it
* Bind these values as text and parse them in the generated code

For bodies and other values read as JSON:

* Check what was read: a model checks its own numbers, and the generated code checks those outside a model
* A converter for `float` and `double` in the JSON settings

## Decision Outcome

Chosen option: "Check the text as sent" and "Check what was read".

* A `float`, `double` or `decimal` of the route, query or headers takes a sign, digits, a decimal point and, for floating point, an exponent, with white space around them, as before. Thousands separators, a trailing sign, `NaN`, infinity and a number too large for the type get `400`. A parameter sent twice is refused, even where one of the two values is empty, and so is an empty item of a list.
* In the Minimal API style, the handlers declare the same types as before, and the endpoint checks the text first. In the controllers style, the generated binder does.
* A model that can hold a `float` or `double` implements `IJsonOnDeserialized` and refuses what is not finite. A list, dictionary or union that no model holds is checked where it is read: a body, a line of a stream, a part of a multipart body, and a value read as text.
* An `unknown` value keeps the text it was sent, so nothing is read as a number there.

### Consequences

* Good, because every value is read as the same number or refused.
* Good, because the signatures of handlers and services, and the OpenAPI document, do not change.
* Bad, because a client that sent thousands separators, `NaN` or `Infinity` is now refused.
* Neutral, because `IJsonOnDeserialized` also runs when the code of the host deserializes these models with System.Text.Json, which then throws `JsonException` for such a number.
* Bad, because the problem for such a number in a model does not say where it is in the body.
* Neutral, because a number the service itself sets to `NaN` still fails to be written.

### Confirmation

`test/dotnet/binding.Tests` calls the route, query, headers, cookies and bodies over HTTP, and `test/routes.test.ts` tests the generated code.

## Pros and Cons of the Options

### Bind these values as text and parse them in the generated code

* Good, because there is one place that parses them.
* Bad, because the handlers, which are public ([ADR 0078](0078-make-handlers-public-for-tests.md)), would take `string` where they took a number.

### A converter for `float` and `double` in the JSON settings

* Good, because one place covers every value.
* Bad, because ASP.NET Core cannot describe a type that a converter of ours reads, so the OpenAPI document would lose the type of every such number.
* Bad, because the settings are also those of the host's own types, and a converter would replace their number handling.

## More Information

This supersedes the statement in [ADR 0073](0073-read-inputs-strictly.md) that numbers follow .NET, which accepts `NaN` for floating point. The agent chose the options.
