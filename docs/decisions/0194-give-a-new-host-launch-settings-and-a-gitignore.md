---
status: accepted
date: 2026-12-23
decision-makers: Claude
---

# Give a new host launch settings and a .gitignore

## Context and Problem Statement

A scaffolded host had no `Properties/launchSettings.json`, so `dotnet run` and an IDE started it in `Production`: no OpenAPI document, no exception details and a warning about the HTTPS port. Build output was offered to git ([issue 411](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/411)).

## Considered Options

* Write them when missing, like the other host files
* Write them only for a new host

## Decision Outcome

Chosen option: "Write them only for a new host", one with no project file yet. In a host that already runs, launch settings would change the environment `dotnet run` starts it in, and compiling a spec must not do that.

* The `http` profile comes first, on port 5080, and `https` adds 7080. Both set `ASPNETCORE_ENVIRONMENT=Development`. Port 5000 is avoided because macOS uses it.
* `.gitignore` holds `bin/` and `obj/` and sits beside the solution.
* No `appsettings.Development.json`: there is nothing to put in it yet.

### Consequences

* Good, because a new host behaves as a `dotnet new webapi` project does.
* Bad, because an existing host has to add the files by hand.
