---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Derive default C# names from the TypeSpec service namespace

## Context and Problem Statement

The emitter creates a solution, projects and namespaces. What should they be called when the user sets no naming option?

## Decision Drivers

* Meaningful names without configuration
* Users can override them

## Considered Options

* Derive from the service namespace
* Use a fixed default, `ServiceProject`

## Decision Outcome

Chosen option: "Derive from the service namespace", because the output is meaningful without any configuration.

For a service namespace `Acme.Widgets`:

| Item | Default name |
|---|---|
| Solution file | `Acme.Widgets.slnx` |
| Generated class library | `Acme.Widgets.Generated` |
| Host web project | `Acme.Widgets.Api` |
| Test project | `Acme.Widgets.Api.Tests` |
| Service interface for `interface Widgets` | `IWidgetsService` |

Two emitter options override the defaults:

* `project-name` replaces `Acme.Widgets` in solution and project names.
* `root-namespace` replaces the root C# namespace. When unset, it follows `project-name`.

### Consequences

* Good, because different services get different names automatically.
* Bad, because renaming the service namespace renames projects, while the host project is never overwritten. Safe regeneration (#20) must handle or report this.
* Bad, because specs with several services, or no service namespace, need a further rule. That is not decided here; [issue 9](https://github.com/two4suited/openapi.gen.serverside/issues/9) owns it.

### Confirmation

Emitter tests cover the default names and both overrides (#7, #9).

## Pros and Cons of the Options

### Derive from the service namespace

* Good, because names reflect the API.
* Bad, because it needs rules for unusual specs.

### Use a fixed default, `ServiceProject`

* Good, because it is predictable and matches Microsoft's alpha emitter.
* Bad, because most users would have to set options to get useful names.
