---
status: accepted, partly superseded by [0195](0195-read-multipart-forms-in-the-action-not-in-mvc.md)
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Check the values of multipart parts and record what the form cannot read

## Context and Problem Statement

[ADR 0176](0176-read-multipart-bodies-from-the-form-into-a-record.md) reads the parts of a multipart body from `IFormCollection` and left some things out, tracked in [issue 326](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/326): the constraints on the values of parts were not checked, and parts with headers of their own, parts of a union, a literal or a nullable type, `multipart/mixed` and a file sent without a filename were not generated. Which can be done, and which cannot with the form as the source?

## Considered Options

* Check the values in the generated reader, and keep reading the form; record what the form cannot give
* Read the body with `MultipartReader` instead of the form, which gives every part its headers and bytes
* Check the record afterwards, with `Validator.TryValidateObject` on the generated record

## Decision Outcome

Chosen option: "Check the values in the generated reader, and keep reading the form; record what the form cannot give", because it makes the constraints work now, in both styles, with the attributes that every other value uses, and costs no change to how the body is read.

* A part that holds a value (text, a number, an enum, JSON) is checked as a parameter is, with `Parameters.Check` and the same `Validation` attributes: those on the scalar or property it holds, what a list or dictionary holds, and the properties of a model, through `ModelsWithin`. A part that breaks one is `400` and the problem names the part. A repeated part is checked item by item. A constraint no attribute can check reports `constraint-not-checked`, as elsewhere.
* The first part that breaks a constraint is reported, not all of them: the reader runs before the handler's own checks, so it cannot add to their list without a larger change. The first problem of each part is still listed in full.
* A literal part is read as its type, as a literal parameter is, and is not compared with the literal. A part of a union is read as JSON when every case is a model, a list or a dictionary, which is the form the union has on the wire; a union with a scalar case has no one text for it and stays reported.
* Not generated, and why:
  * **Headers of a part, a file sent without a filename, `multipart/mixed`:** `IFormCollection` keeps the headers of a file only, none of a field, treats a part without a filename as a field whose text is decoded (so not its bytes), and reads only `multipart/form-data`. All three need the body read by `MultipartReader`, which gives the parts in the order they arrive. A service is given all parts at once, so they would be buffered by code of ours, which ASP.NET Core already does with limits that a host can set; the limits, the antiforgery behaviour and the `400` and `413` answers would then be ours to keep. That is a rewrite of the reader for what few specs use, so they stay reported (headers, mixed) or answered `400` (no filename).
  * **A nullable part:** a part is present or absent, and the form has no `null` for it, so `HttpPart<string | null>` has no wire form that differs from an optional part.
* Not changed: a form too large is `400` with a minimal API and the message of ASP.NET Core with a controller; both come from `ReadFormAsync`, and a `413` needs the same reader.

### Consequences

* Good, because values of parts meet the same constraints as other values do, which the `multipart` sample checks in both styles and with mocks.
* Bad, because only the first broken part is named, and a literal part is not compared.
* Bad, because headers of a part, `multipart/mixed` and a file without a filename stay unsupported until the body is read by `MultipartReader`; that is the option to take if a spec needs them.

## Pros and Cons of the Options

### Read the body with `MultipartReader`

* Good, because it gives every part its headers and bytes, and a large file could be streamed.
* Bad, because it replaces the reader of ADR 0176 and its limits, for features few specs use.

### Check the record afterwards

* Good, because attributes sit on the record's properties.
* Bad, because the names of the parts would be property names, not the wire names, in the problem, and the record's properties are not validated for the models inside them without more attributes.
