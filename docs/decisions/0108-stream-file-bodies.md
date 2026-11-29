---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Stream file bodies, and limit their size with a decorator

## Context and Problem Statement

What does a service see of a `File` body, so that a large file is not held in memory, and how are size limits set?

## Considered Options

* One generated `FileContent` holding a stream, with a `@maxRequestBodySize` decorator
* A type for each `File` model of the spec
* ASP.NET Core's `Stream` and file result types in the service contract
* `byte[]` contents

## Decision Outcome

Chosen option: "One generated `FileContent` holding a stream, with a `@maxRequestBodySize` decorator", because it keeps services free of HTTP types and large files out of memory.

* `FileContent` has the stream, a content type and a file name. Every file body uses it, textual ones too.
* A request's content is the request body. When the spec names its types, another type or none is refused, and a response may use only those types.
* A response disposes the stream, sends the content type of the file or else of the spec, and a name as an attachment.
* The server's size limit applies unless an operation declares `@maxRequestBodySize`.
* A file inside a JSON body stays a model with base64 contents.

### Consequences

* Good, because the same service works in both styles, and a test can give it a `MemoryStream`.
* Bad, because the types of a `File` model are not told apart in C#.
* Bad, because range requests, caching headers and inline display are not offered.
* Bad, because `@maxRequestBodySize` is our own, and other emitters ignore it or refuse it.

## Pros and Cons of the Options

### A type for each `File` model of the spec

* Good, because a signature would say which kind of file it takes.
* Bad, because there would be many identical types.

### ASP.NET Core's `Stream` and file result types in the service contract

* Good, because every ASP.NET Core feature is at hand.
* Bad, because the contract would depend on HTTP, against [ADR 0019](0019-nest-case-types-in-result-unions.md)'s results, and a content type and name need a place anyway.

### `byte[]` contents

* Good, because it is simple.
* Bad, because a large file would be held in memory, which issue 46 rules out.

## More Information

Proposed by the agent. Implements [issue 46](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/46). The owner accepted it on 2026-11-29.
