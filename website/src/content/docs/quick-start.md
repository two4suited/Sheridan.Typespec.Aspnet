---
title: Quick start
description: Install the emitter and compile a spec.
---

:::caution[Early development]
Compiling currently writes only a placeholder file.
:::

You need Node.js 22 or later and access to the repository.

## Install

Download the packed emitter from a [release](/releases/), then add it to a TypeSpec project:

```bash
npm install --save-dev ./typespec-aspnet-<version>.tgz
```

## Compile

```bash
npx tsp compile . --emit typespec-aspnet
```

Output goes to `tsp-output/typespec-aspnet/`. See [Options](/options/) to configure it.
