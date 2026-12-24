---
status: accepted
date: 2026-12-24
decision-makers: Claude
---

# Keep MVC from reading multipart forms

## Context and Problem Statement

A controller action with a multipart body reads it with the generated reader, as a Minimal API handler does. MVC reads the form before that, to bind from it, and answered one it could not read with a validation problem of its own, and a body too large with `400` in place of `413` ([issue 418](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/418)).

## Considered Options

* Remove MVC's form value providers from the multipart actions
* Remove them for the whole application
* Turn MVC's error into the generated one

## Decision Outcome

Chosen option: "Remove MVC's form value providers from the multipart actions", with a resource filter on each. Nothing generated binds from the form, so nothing is lost, and both styles then answer from the same reader. Removing them for the application would change the host's own controllers. MVC's error keeps only a message, so what was wrong with the body could not be told from it.

### Consequences

* Good, because the styles answer alike. A body too large is now `413` in both, which replaces what [ADR 0180](0180-check-the-values-of-multipart-parts-and-record-what-the-form-cannot-read.md) left unchanged.
* Bad, because a filter of the host that binds from the form in such an action finds no values there.
