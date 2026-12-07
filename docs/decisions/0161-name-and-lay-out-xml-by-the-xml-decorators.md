---
status: accepted
date: 2026-12-06
decision-makers: Brian Sheridan
---

# Name and lay out XML as the XML decorators say, in requests and responses

## Context and Problem Statement

XML request bodies were read as JSON ([0085](0085-read-form-and-xml-bodies-as-json.md)) with every element named as its JSON property, a list as a repeated element, and the decorators of `@typespec/xml` and XML names set with `@encodedName` reported as errors. XML response bodies were not generated at all. The conformance specs `payload/xml` and `payload/pageable` could not be generated ([issue 254](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/254)). How are XML names, attributes, namespaces and lists handled, and how is XML written?

## Considered Options

* Give each shape the XML layout of its model, read it with that, and write responses with the same shapes
* Serialize XML with `XmlSerializer` and attributes
* Keep refusing the decorators and XML responses and record why

## Decision Outcome

Chosen option: "Give each shape the XML layout of its model, read it with that, and write responses with the same shapes", because the shapes already exist for reading, and one description keeps what is read and what is written alike.

* A shape holds, for each property, its XML name (`@name`, or `@encodedName` for `application/xml`, or its own name), whether it is an attribute, whether it is unwrapped, and its namespace. A model holds its element name and namespace, and a list the element name of its items: the name of the item's model or scalar, such as `string` or `int32`, or the one `@name` gives it.
* A list is, by default, an element of the property's name holding an element for each item, as TypeSpec says. With `@unwrapped` it is an element of the property's name for each item. A list repeated in elements of the property's name is read too, as it was read before, unless the element holds only elements named as the items.
* An unwrapped property that is not a list or model is the text of the element.
* A response body sent only as XML is written from the JSON the generated converters make, laid out by its shape, and sent as text. A namespace gets its prefix declared on the element that uses it.
* `@typespec/xml` is read when the spec loads it; it is an optional peer dependency.
* A union whose cases are not written alike, a `@discriminated` union, a tuple, a merge patch and a form body that is not a model or dictionary are still reported as errors in a form or XML body. Neither format says which case a value is, an XML element or form field has no place for a discriminator that is not a property, a tuple has no names, and a merge patch needs `null`, which neither can send. A response that offers both JSON and XML is sent as JSON, as before.

### Consequences

* Good, because `payload/xml` and `payload/pageable` generate, and requests of the former round trip with the decorators.
* Good, because the XML written is the XML read.
* Bad, because the stand-in service of the conformance run builds each response from the JSON of a scenario, so its XML response scenarios, and the pageable scenarios that follow a link or need a header, are listed as limits of the test. The written XML is checked by `test/dotnet/results.Tests`.
* Bad, because reading tolerates a list the spec would write wrapped as repeated elements.
* Neutral, because XML declarations and indentation are not written.

### Confirmation

`test/dotnet/results.Tests` writes XML for each decorator, `test/dotnet/binding.Tests` reads it, and `npm run conformance:serve` runs `payload/xml` and `payload/pageable`.

## Pros and Cons of the Options

### Give each shape the XML layout of its model

* Good, because there is one description of a body for both directions.
* Bad, because XML is written from JSON, so what JSON cannot say, such as a number kept as text, is lost.

### Serialize XML with `XmlSerializer`

* Good, because it is what .NET offers.
* Bad, because it needs attributes on the generated records, and does not follow the names, namespaces or lists of TypeSpec.

### Keep refusing

* Good, because nothing is written that could differ.
* Bad, because a spec with XML responses cannot be generated.
