---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Generate Minimal API or controllers, chosen by option

## Context and Problem Statement

Users want either ASP.NET Core style. Both must share a service layer where developers write their code. Which styles are generated, and which is the default?

## Decision Drivers

* Support both styles
* Follow Microsoft's guidance

## Considered Options

* Both styles, Minimal API by default
* Both styles, controllers by default
* One style only (not offered; listed for completeness)

## Decision Outcome

Chosen option: "Both styles, Minimal API by default", because both styles are required, and the default follows Microsoft's recommendation. The agent proposed the default in the project plan, which the owner approved.

### Consequences

* Good, because switching style leaves the service layer unchanged.
* Bad, because validation differs: `AddValidation()` does not cover MVC, so parity needs tests.
* Bad, because Native AOT can only ever apply to Minimal API output.

### Confirmation

The `style` option is defined in [issue 7](https://github.com/two4suited/openapi.gen.serverside/issues/7), and the parity suite in [issue 35](https://github.com/two4suited/openapi.gen.serverside/issues/35). Minimal API is built first.

## Pros and Cons of the Options

### Both styles, Minimal API by default

* Good, because Microsoft recommends Minimal APIs for new projects.
* Bad, because two outputs must be kept equivalent.

### Both styles, controllers by default

* Good, because it matches Microsoft's alpha emitter, which emits controllers.
* Bad, because it differs from Microsoft's recommendation for new projects.

### One style only (not offered; listed for completeness)

* Good, because there is less to build.
* Bad, because it does not meet the requirement.

## More Information

[ASP.NET Core APIs overview](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/apis?view=aspnetcore-11.0)

The owner required both styles and approved the plan that proposed the default. The agent drafted the context, drivers, options, pros and cons.
