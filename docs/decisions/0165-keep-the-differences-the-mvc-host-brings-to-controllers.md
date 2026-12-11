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
* **Endpoint display names.** MVC names an endpoint after its controller and action. The route name for link generation is already the operation's, set with `EndpointNameMetadata`.
* **MVC settings of the host.** A host that adds MVC to its services chooses them for every controller, as it does for its own; answers the spec declares do not depend on them, except `ReturnHttpNotAcceptable`, which a client sees.
* **Reserved route parameter names.** MVC takes these names as route values for itself, so the route says `_action` with as many `_` as it takes to be unlike the other names; clients see no difference.

### Consequences

* Good, because the generated controllers follow MVC and stay small.
* Bad, because the two styles differ in these four ways in logs, tags, filters and API explorers.

## Pros and Cons of the Options

### Remove each by working around MVC in generated code

* Good, because the styles would differ less.
* Bad, because it needs the application's name before the host exists, a replacement for MVC's route values, and a way to keep filters off, each fragile across ASP.NET Core versions.

## More Information

The owner asked for the issues of version 1.6 to be done without asking for each; this is the choice made for #255. Nothing is generated differently.
