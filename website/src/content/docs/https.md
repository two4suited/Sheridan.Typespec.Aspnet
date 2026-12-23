---
title: HTTPS
description: What a new host does with HTTP, behind a proxy, and what to add to an older host.
---

Tokens, API keys and passwords must travel only over HTTPS. A new [host](/quick-start/) asks callers to use it outside development ([ADR 0139](/decisions/0139-enforce-https-in-new-hosts/)). The generated library does not: it serves whatever your host gives it.

## What a new host does

`Program.cs` holds these lines, before `Use<Name>Api()`:

```csharp
// Set EnforceHttps to false behind a proxy that handles HTTPS for this app.
if (!app.Environment.IsDevelopment() && app.Configuration.GetValue("EnforceHttps", true))
{
    app.UseHsts();
    app.UseHttpsRedirection();
}
```

| When | Over HTTP | Over HTTPS |
|---|---|---|
| In development | Served | Served |
| Elsewhere, with a [known HTTPS port](#the-https-port) | `307` to the HTTPS address | Served, with `Strict-Transport-Security` |
| Elsewhere, with no known HTTPS port | **Served**, with a warning in the log | Served, with `Strict-Transport-Security` |
| `EnforceHttps` is `false` | Served | Served |

The environment is `Production` unless something sets another, such as `ASPNETCORE_ENVIRONMENT=Development`. The launch settings of a new host set it for `dotnet run` and IDEs, over a variable set in your shell; `--no-launch-profile` skips them, and a published app does not use them. `appsettings.json` of a new host holds `"EnforceHttps": true`; set it to `false` there, in another settings file, or with the environment variable `EnforceHttps`.

## What a redirect does not do

A redirect answers after the request has arrived, so a caller that starts with HTTP has already sent its token or key unprotected. API clients may also not follow it. [Microsoft's guidance for APIs](https://learn.microsoft.com/aspnet/core/security/enforcing-ssl) is not to listen on HTTP at all, or to refuse such a request with `400`. Where you can, give the app only HTTPS addresses, such as `ASPNETCORE_URLS=https://*:443`, or have your proxy accept only HTTPS.

HSTS tells a browser to use HTTPS from then on; other clients usually ignore it. ASP.NET Core sends it for 30 days, never to `localhost`, `127.0.0.1` or `[::1]`. A browser remembers it, so be sure the name will keep serving HTTPS. To change it, configure `builder.Services.AddHsts(...)`. A response made for an error, such as a `500` or a `501`, does not carry the header.

## The HTTPS port

The redirect needs to know the port to send callers to. ASP.NET Core takes it from the `HTTPS_PORT` setting (environment variable `HTTPS_PORT` or `ASPNETCORE_HTTPS_PORT`), or from an HTTPS address the app listens on. Without one it does not redirect: it logs `Failed to determine the https port for redirect` and answers over HTTP. Outside development, this is so for an app started with only HTTP addresses, and for a container that listens only on HTTP.

## Behind a proxy that handles HTTPS

Where a proxy or load balancer ends HTTPS and calls the app over HTTP, choose one.

**Let the proxy enforce it.** Have it redirect or refuse HTTP, and send HSTS if browsers call. Then turn the app's own rule off:

```json
"EnforceHttps": false
```

Make sure that only the proxy can reach the app.

**Let the app enforce it.** The app must be told how the caller connected, with the [forwarded headers middleware](https://learn.microsoft.com/aspnet/core/host-and-deploy/proxy-load-balancer). Without it, no HSTS is sent, and an app that knows an HTTPS port redirects a caller who used HTTPS to the same address again and again. Name your proxy in `Program.cs`, with its own address in place of this one:

```csharp
using System.Net;
using Microsoft.AspNetCore.HttpOverrides;
```

```csharp
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedProto;
    options.KnownProxies.Add(IPAddress.Parse("10.0.0.100"));
});
```

Call `app.UseForwardedHeaders();` straight after `builder.Build()`, before the HTTPS lines, and set `HTTPS_PORT` to the proxy's port, such as `443`.

Setting `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` does this without code, but believes the header from any caller. Use it only where nothing but the proxy can reach the app.

## Local development

In development nothing changes. To run on your machine as in production, over HTTP, use `dotnet run --no-launch-profile --urls http://localhost:5199` and expect the warning above. To try HTTPS, trust the development certificate with `dotnet dev-certs https --trust` and listen on an HTTPS address.

Tests with `WebApplicationFactory` run in development unless told otherwise.

## An existing host

Host files are written only when missing, so a host made by an earlier version does not change, and serves HTTP as before. To enforce HTTPS:

1. In `Program.cs`, add the [lines above](#what-a-new-host-does) after `builder.Build()` and before `app.Use<Name>Api()`, and before `app.UseCors(...)` if you call it.
2. Optionally add `"EnforceHttps": true` to `appsettings.json`. It is `true` when absent.
3. Give the app its [HTTPS port](#the-https-port), or set it up [behind your proxy](#behind-a-proxy-that-handles-https).

If your host already redirects or listens only on HTTPS, you need nothing. The same lines work in your own project with [`scaffold-host: false`](/quick-start/#without-the-host).
