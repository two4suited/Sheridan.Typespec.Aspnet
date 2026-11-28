---
title: Quick start
description: Install the emitter and compile a spec.
---

:::caution[Early development]
Compiling currently writes C# models, enums, unions and their JSON converters, including separate request shapes, validation attributes, the JSON setup and service interfaces, with no server around them.
:::

You need Node.js 22 or later, a TypeSpec project with `@typespec/compiler` and `@typespec/http` 1.18, and access to the repository.

## Install

Download the packed emitter from a release with the GitHub CLI, then add it to your project. See [installing a release](/releases/#installing-a-release).

```bash
gh release download <tag> --repo two4suited/Sheridan.Typespec.Aspnet --pattern "*.tgz"
```

```bash
npm install --save-dev ./sheridan-typespec-aspnet-<version>.tgz
```

## Compile

```bash
npx tsp compile . --emit sheridan-typespec-aspnet
```

Output goes to `tsp-output/sheridan-typespec-aspnet/`. See [Options](/options/) to configure it.

## Use the generated code

Until a project is generated for you, include the files in a .NET 11 project that has nullable reference types and references ASP.NET Core:

```xml
<ItemGroup>
  <FrameworkReference Include="Microsoft.AspNetCore.App" />
  <Compile Include="../tsp-output/sheridan-typespec-aspnet/**/*.cs" />
</ItemGroup>
```

A web project (`Microsoft.NET.Sdk.Web`) already has the reference. Then see [generated models](/models/) for the JSON settings to use.
