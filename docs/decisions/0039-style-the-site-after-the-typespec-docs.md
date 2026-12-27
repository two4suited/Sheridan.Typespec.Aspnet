---
status: superseded by 0199
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Style the documentation site after the TypeSpec docs

## Context and Problem Statement

The site used Starlight's default look. Readers of an emitter usually come from the TypeSpec documentation. How should the site look?

## Considered Options

* Follow the TypeSpec docs' layout and colours, with our own name
* Keep Starlight's default look

## Decision Outcome

Chosen option: "Follow the TypeSpec docs' layout and colours, with our own name", because the owner asked for it.

### Consequences

* Good, because navigation, colours and the home page feel consistent with TypeSpec.
* Bad, because the light and dark switch cannot return to following the system setting once used, as Starlight's menu could.
* Bad, because the home page has no section links or theme switch on a phone; its two buttons lead into the site.
* Neutral, because their name and logo are not used, so the site does not pass as theirs.

### Confirmation

The styles are in `website/src/styles/` and the overrides in `website/src/components/`.

## Pros and Cons of the Options

### Follow the TypeSpec docs' layout and colours, with our own name

* Good, because it feels familiar to TypeSpec users.
* Bad, because component overrides must be kept working across Starlight upgrades.

### Keep Starlight's default look

* Good, because there is nothing to maintain.
* Bad, because the owner wants it to look like the TypeSpec docs.

## More Information

The owner stated this decision. The agent drafted the context, options, pros and cons.
