---
status: accepted
date: 2026-12-11
decision-makers: Brian Sheridan
---

# Keep the differences the MVC host brings to controllers

## Context and Problem Statement

With `controllers`, unlike Minimal APIs, an operation outside any namespace is tagged in OpenAPI with the controller's name, endpoint display names differ, MVC settings of the host such as global filters apply to the generated controllers, and a path parameter named `action`, `area`, `controller`, `handler` or `page` has a leading `_` in the route ([issue 255](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/255)). Should each be removed, or kept and recorded?

## Considered Options

* Keep all four and record why
* Remove each by working around MVC in generated code

## Decision Outcome

Chosen option: "Keep all four and record why", because each comes from how MVC works, and removing it would mean generated code that fights MVC, which is more to maintain than the difference costs. The [controllers page](https://github.com/two4suited/Sheridan.Typespec.Aspnet/blob/main/website/src/content/docs/controllers.md#differences-between-the-styles) lists them, and they are outside the compatibility policy.

* **Tag of an operation outside any namespace.** Minimal APIs fall back to the application's name, which a generated convention cannot read before the host is built. Add `@tag` or a namespace to the spec to give both styles the same tag.
* **Endpoint display names.** MVC names an endpoint after its controller and action. The endpoint name, used for link generation by name and as the operation id, is already the operation's, set with `EndpointNameMetadata`; the route name that Minimal APIs also set is not set for controllers.
* **MVC settings of the host.** A host that adds MVC to its services chooses them for every controller, as it does for its own. The generated binders decide how a bad request is refused, so those answers do not depend on them. The host's own filters, and `ReturnHttpNotAcceptable`, which can answer 406 where [ADR 0164](0164-send-the-content-type-the-request-accepts.md) never does, can change what clients see, as they would for the host's own controllers.
* **Reserved route parameter names.** MVC takes these names as route values for itself, so the route says `_action` with as many `_` as it takes to be unlike the other names; requests and responses are unchanged, while link generation, API explorers and possibly the served OpenAPI document see the `_` name.

### Consequences

* Good, because the generated controllers follow MVC and stay small.
* Bad, because the two styles differ in these four ways in logs, tags, filters, answers a host's filters change, and API explorers.

## Pros and Cons of the Options

### Keep all four and record why

* Good, because nothing is generated against MVC.
* Bad, because the styles are not alike in these four ways.

### Remove each by working around MVC in generated code

* Good, because the styles would differ less.
* Bad, because it needs the application's name before the host exists, a replacement for MVC's route values, and a way to keep filters off, each fragile across ASP.NET Core versions.

## More Information

The owner asked for the issues of version 1.6 to be done without asking for each; this is the choice made for #255. Nothing is generated differently.
