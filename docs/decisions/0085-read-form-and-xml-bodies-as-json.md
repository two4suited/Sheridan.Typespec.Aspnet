---
status: superseded in part by [0140](0140-refuse-cross-site-requests-to-forms-and-cookie-keys.md)
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Read form and XML request bodies as JSON

## Context and Problem Statement

An operation whose request body may be JSON, form data or XML is reported as `unsupported-type`, as five operations of the Swagger Petstore are ([issue 123](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/123)). The owner chose to accept all three. How does a generated server read form and XML bodies?

## Considered Options

* Turn form and XML bodies into JSON before they are bound
* Use ASP.NET Core's form binding and `XmlSerializer`

## Decision Outcome

Chosen option: "Turn form and XML bodies into JSON before they are bound", because the generated converters, validation and error responses then treat every format as they treat JSON, in both server styles.

XML elements are named as JSON properties are, and an array is a repeated element. The decorators of `@typespec/xml`, which rename elements, make attributes, unwrap arrays and set namespaces, are reported as unsupported for now.

### Consequences

* Good, because one set of rules reads and checks a body.
* Bad, because the emitter has to generate the conversion, which has to know the type of each value.
* Bad, because accepting forms lets another website make a browser send them, which a host signing users in with cookies has to guard against.
* Neutral, because an XML body is held whole while it is read, so it is limited to 4 MB and 64 levels.
* Bad, because XML that depends on `@typespec/xml` decorators is not read yet.

### Confirmation

.NET tests send the same values in each format.

## Pros and Cons of the Options

### Turn bodies into JSON before binding

* Good, because behaviour matches between formats.
* Bad, because it is code of our own.

### ASP.NET Core's form binding and `XmlSerializer`

* Good, because less code is generated.
* Bad, because `XmlSerializer` cannot read dates, durations or dictionaries of the generated models, and form binding handles only simple shapes.

## More Information

The owner chose both rules on 2026-11-28.
