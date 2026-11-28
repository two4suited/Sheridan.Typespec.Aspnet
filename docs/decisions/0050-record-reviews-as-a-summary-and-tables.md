---
status: superseded by 0052
date: 2026-11-27
decision-makers: Brian Sheridan
---

# Record reviews as a summary and tables

## Context and Problem Statement

Review results were posted on pull requests as dense paragraphs. How are they written?

## Considered Options

* A result line, a count table and one row per finding
* Short paragraphs

## Decision Outcome

Chosen option: "A result line, a count table and one row per finding", because the owner asked for a format that is easier to read; the agent chose the layout.

### Consequences

* Good, because every finding and what happened to it is visible.

### Confirmation

[CONTRIBUTING](../../CONTRIBUTING.md#pull-requests) holds the template.

## Pros and Cons of the Options

### A result line, a count table and one row per finding

* Good, because the outcome and each finding can be scanned.
* Bad, because it takes more effort to write.

### Short paragraphs

* Good, because they are quick to write.
* Bad, because findings run together and are hard to check.

## More Information

The owner asked for easier-to-read reviews. The agent designed the layout and drafted this record.
