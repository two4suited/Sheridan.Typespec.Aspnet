---
status: accepted
date: 2026-12-27
decision-makers: Brian Sheridan
---

# Colour the documentation site ink and amber

## Context and Problem Statement

The site, its favicon and its diagrams used the TypeSpec documentation's blue and purple with gradients ([ADR 0039](0039-style-the-site-after-the-typespec-docs.md)). The owner does not like the gradients, which read as machine-made. Which colours should the site and the other Sheridan documentation sites use?

## Considered Options

* Ink and amber: ink `#1F2933`, burnt amber `#B45309` and warm paper `#F7F5F0`, in solid colours
* Keep the TypeSpec colours and gradients

## Decision Outcome

Chosen option: "Ink and amber", because the owner picked it from swatches. The layout still follows the TypeSpec documentation.

### Consequences

* Good, because the Sheridan documentation sites share one palette.
* Bad, because the site no longer matches the colours of the TypeSpec documentation.

### Confirmation

`website/src/styles/typespec.css`, `website/src/components/Hero.astro`, the favicons and `website/scripts/diagrams.mjs` use these colours, with no gradients.
