---
title: Regeneration
description: What a compile rewrites, what it leaves alone, and what you change by hand.
---

## The two folders

| Folder | Rewritten on compile |
|---|---|
| `tsp-output/sheridan-typespec-aspnet/<Name>.Generated/` | Yes. Do not edit it or add files to it |
| `server/` | No. Each file is created only when it is missing, and is yours |

`<Name>` is your service namespace, or the [`project-name`](/options/) option, which also names the folders `host-output-dir` and `emitter-output-dir` hold.

If you keep `tsp-output` out of source control, run `tsp compile` before `dotnet build`, locally and in CI.

## When the spec changes

| Change | What happens | What you do |
|---|---|---|
| A new operation | Its interface gains a method | Add the method to your service; the build fails until you do |
| A new interface | It gets a new [stub](/service-layer/#stubs) | [Register it](/service-layer/#registration) in `Program.cs` |
| A new validator for [API keys or Basic](/authorization/#api-keys-and-basic-authentication) | It gets a new stub | Register it in `Program.cs` |
| A removed type or operation | Its generated files are deleted | Remove your code that used it |
| A file you added to the generated folder | It is not deleted | Keep your code out of that folder anyway |

The emitter lists what it wrote in a manifest in the generated folder, and deletes only files listed there. A file that is no longer generated but that you changed is left, with a [warning](/diagnostics/).

## When you change your settings

| Change | What you do |
|---|---|
| The output folder | Correct the project reference in `server/<Name>.Api/<Name>.Api.csproj`. A warning gives the path |
| The root namespace | Update the `using` lines and the `global::` type names in `Program.cs` and in each stub |
| The project name | A new solution and host are created beside the old ones: move your code across, then delete the old `<Name>.Generated` and `<Name>.Api` folders and `<Name>.slnx` |
| `mocks` turned on later | Nothing changes. Delete a stub to have it written again |
| `scaffold-tests` turned on later | The test project is created; add it to the solution as the warning says |

A host file you delete, move or rename is written again on the next compile. Delete the new copy, or a class declared twice fails the build.
