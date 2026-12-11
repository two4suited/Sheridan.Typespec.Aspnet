---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Read multipart bodies from the form into a record

## Context and Problem Statement

[Issue 47](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/47) asks for `@multipartBody` and `HttpPart` bodies to be generated: part names, how many of each, and their content types as the spec says, repeated parts, mixed content, and what to do about antiforgery for form posts. [ADR 0109](0109-move-multipart-and-streaming-after-1-0.md) left them out of 1.0, and they were reported as errors. What does a service receive, and how are the parts read?

## Considered Options

* A record for each body, read from `IFormCollection`
* Parameters of `IFormFile`, `[FromForm]` and the like, which ASP.NET Core binds
* Read the parts one at a time as they arrive, with `MultipartReader`, and give the service a stream of parts

## Decision Outcome

Chosen option: "A record for each body, read from `IFormCollection`", because it gives a service the shape the spec has, in both styles, with the same code, and every scenario of `payload/multipart` of TypeSpec's HTTP specs passes with it (17 of 17, in both styles).

* The body is a record, `<Group><Operation>Parts`, in the namespace of the service, with a property for each part named by the part, with a `JsonPropertyName` of the part's own name. A required part is `required`; an optional one is `T?`; a repeated one is `T[]`, empty when none is sent.
* A part of text, a number, a boolean, a date or an enum is read as a query value is. A model, a list or a dictionary is read as JSON, whether it is sent as a field or a file. A `File` is a `FileContent` with its `ContentType` and `FileName`, and `bytes` are read into memory.
* A generated reader (`<Parts>Reader`) makes the record from the form; the handler or action calls it, as it does for a file body. Anything it cannot read is `400`, as for other values by hand, and a request that is not `multipart/form-data`, or a file of another content type than the part names, is `415`.
* The document describes the body from the record, with a file as `type: string, format: binary`.
* Antiforgery: the operation is a form, so the server already refuses cross-site requests to it ([ADR 0140](0140-refuse-cross-site-requests-to-forms-and-cookie-keys.md)), which is what the token would add. Nothing reads a token.
* A file or `bytes` part must be sent with a filename, as ASP.NET Core takes a part for a file only then, and answers `400` otherwise, never ignoring it. A part sent as a file is read in the character set its content type names.
* Partly superseded by [ADR 0179](0179-check-the-values-of-multipart-parts-and-record-what-the-form-cannot-read.md): constraints on part values are now checked, and literal parts and unions of models are read. The rest of this list stands. Reported as errors: parts with headers of their own, parts that are not named, two parts of one name, parts of a union, a literal or a nullable type, a part that holds a multipart body, and `multipart/mixed`. A constraint on the value of a part is not checked yet.

### Consequences

* Good, because a service gets one typed value, in both styles, and a spec's parts can be read, fake and tested like other values.
* Good, because it works under Native AOT, and the `aot` sample checks it.
* Bad, because the form is read whole first: ASP.NET Core holds files in memory up to a limit and then in a file, so a large file is not streamed, unlike a file body. Limits are those of `FormOptions`.
* Bad, because constraints on the values of parts are not checked, which [issue 326](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/326) tracks with the rest.

## Pros and Cons of the Options

### Parameters of `IFormFile`, `[FromForm]`

* Good, because ASP.NET Core does the binding.
* Bad, because a spec's parts, with their cardinality, content types and models as JSON, are not what it binds, and the minimal API form of it asks for an antiforgery token that the spec never mentions, where the controller form does not.

### Read the parts as they arrive

* Good, because a large file need not be buffered.
* Bad, because parts arrive in an order the spec does not fix, so a service could not be given all of them at once. It stays a possible later option, for a body of one file.
