---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Deprecate the `skip-format` option

## Context and Problem Statement

`skip-format` is accepted and has no effect ([issue 236](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/236)). The emitter runs no formatter over the C# it writes, so there is no step for the option to skip. The [compatibility policy](0124-promise-compatibility-from-1-0.md) keeps options, their values and their defaults until 2.0. What should become of it?

## Considered Options

* Deprecate it: accept it, warn that it has no effect, and remove it in 2.0
* Give it an effect, by formatting the generated C# unless it is set
* Remove it now
* Keep it as it is, and only document that it does nothing

## Decision Outcome

Chosen option: "Deprecate it", because it tells whoever sets the option that it does nothing, and breaks no settings.

* Setting `skip-format` to `true` or to `false` reports the `deprecated-option` warning, as either will be refused once the option is gone. Leaving it out reports nothing.
* The value is still checked, and the generated files are the same with or without it.
* 2.0 removes the option.

This is not a breaking change, as a minor version may report new warnings.

### Consequences

* Good, because settings that name the option keep working until 2.0.
* Bad, because a build with `--warn-as-error` that sets it fails until it is removed. The warning points at no place in the spec, so `#suppress` cannot silence it.
* Bad, because an option that does nothing stays in the schema until 2.0.

## Pros and Cons of the Options

### Give it an effect

* Good, because the option would do what its name says.
* Bad, because it needs a formatter, which could add a dependency to the build and, at the default of `false`, change every generated file.

### Remove it now

* Good, because nothing useless remains.
* Bad, because the schema refuses unknown options, so settings that name it would fail, which the compatibility policy does not allow before 2.0.

### Keep it as it is

* Good, because no build changes.
* Bad, because only readers of the documentation would learn that it does nothing, and removing it in 2.0 would come as a surprise.

## More Information

Decided by the owner for [issue 236](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/236). The option's default was chosen in [ADR 0034](0034-choose-emitter-option-defaults.md).
