---
status: accepted
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Draw documentation diagrams from a script as PNG files

## Context and Problem Statement

The documentation needs richer diagrams, as PNG images. How are they made and kept up to date?

## Considered Options

* A script draws them as SVG and converts them to committed PNG files
* Draw them in a design tool and commit the images
* Generate them from Mermaid text

## Decision Outcome

Chosen option: "A script draws them as SVG and converts them to committed PNG files", because they can be updated and reviewed with the features they show.

### Consequences

* Good, because one command redraws every diagram.
* Neutral, because the files are committed, as fonts differ between machines.

### Confirmation

`website/scripts/diagrams.mjs` draws them, and the site build fails if a copied document shows a missing diagram from `docs/images/`.

## Pros and Cons of the Options

### A script draws them as SVG and converts them to committed PNG files

* Good, because diagrams are changed in review like code and share one style.
* Good, because it uses a library the site already has.
* Bad, because layout is positioned by hand.

### Draw them in a design tool and commit the images

* Good, because layout is visual.
* Bad, because the source is not in the repository and styles drift.

### Generate them from Mermaid text

* Good, because the source is short.
* Bad, because the look is hard to control and it needs a headless browser.

## More Information

The owner asked for richer PNG diagrams. The agent proposed the method. The owner accepted it on 2026-11-28.
