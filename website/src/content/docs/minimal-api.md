---
title: Minimal API
description: The routes the generated server maps.
---

:::note
[Controllers](/controllers/) are the other style, and share the behaviour of requests and responses described here. Both require what the spec says [of a caller](/authorization/).
:::

With `style: minimal`, the default, each [service interface](/service-layer/) gets an endpoint class, and `Map<Name>Api()` maps them all.

```typespec
@route("/orgs/{org}/widgets")
interface Widgets {
  @get list(@path org: string): Widget[];
  @route("/{id}") @get read(@path org: string, @path id: string): Widget;
}
```

`WidgetsEndpoints.MapWidgetsEndpoints` creates a route group for `/orgs/{org}/widgets`, the segments all its routes share, and maps a named handler for each operation. It returns the group.

## Tags

A group carries the `@tag`s of its interface and the namespaces around it, or the interface's name when there are none. An operation's own tags are added to them.

## Routes

| In TypeSpec | ASP.NET Core |
|---|---|
| `{id}` | `{id}` |
| A label or matrix path parameter, `{.id}` or `{;id}` | The text `.{id}` or `;id={id}` in its segment, matched ignoring case. The OpenAPI document gives it a `style` and `explode`, and the path `{id}`, as OpenAPI adds the prefix itself ([ADR 0153](/decisions/0153-bind-label-and-matrix-path-parameters/)) |
| An optional path parameter, `{/page}` | `{page?}`, at the end of the route |
| A reserved expansion, `{+path}` | `{**path}`, at the end of the route |
| Query expressions and values in a route | Left out of the route |

Routes ASP.NET Core cannot express are reported as [`unsupported-route`](/diagnostics/).

### Server paths

Routes start with the path of the service's `@server` URL: with `@server("https://example.com/api/v3")`, or `@server("/api/v3")`, `@route("/pet")` is served at `/api/v3/pet`. A URL that does not start with `/` starts with its host, or with a parameter standing for one, so `{endpoint}/api` has the path `/api`.

Every server must have the same path, without parameters. Otherwise routes start at the root and [`server-path-ignored`](/diagnostics/) is reported. Routes you add to the host are not moved. The [OpenAPI document](#openapi) is served at the same URL, and its paths include the server path.

## Binding

Each handler declares its inputs with `[FromRoute]`, `[FromQuery]`, `[FromHeader]` and `[FromBody]`, and passes them to your service. An optional value that is not sent is `null`, or the spec's default. A required value that is missing, or any value that cannot be read, gets `400`.

| Value | Read as |
|---|---|
| Text, whole numbers, booleans | As ASP.NET Core reads them |
| `float32`, `float64`, `decimal` | A sign, digits, a decimal point and, for floating point, an exponent; white space around them is accepted. A thousands separator, as in `1,5`, a trailing sign, `NaN`, infinity, and a number too large for the type are refused with `400`, as are a parameter sent twice and an empty item of a list ([ADR 0200](/decisions/0200-refuse-thousands-separators-nan-and-infinity/)) |
| Dates, durations, enums, string unions, URLs, bytes, `@encode` | As in JSON, such as `2024-05-06T07:08:09Z`, `PT1M` or an enum's value |
| Date and time headers | HTTP dates, such as `Mon, 06 May 2024 07:08:09 GMT`, unless encoded otherwise; a list of them is separated by commas too |
| Lists | One value separated by commas; header items are trimmed. A list with `@encode(ArrayEncoding.…)` is separated by a space, pipe or newline instead ([ADR 0154](/decisions/0154-generate-delimited-array-encodings/)); a newline is refused in a header, and its header items are trimmed. An exploded label or matrix list keeps its own separator, whatever the encoding says. In a path, an exploded label list is separated by `.`, as in `.1.2.3`, and an exploded matrix list repeats its name, as in `;ids=1;ids=2`; a matrix list that is not exploded uses commas, as in `;ids=1,2`. These are refused: an exploded list that is not the first parameter of its segment, and an exploded label list of `float32`, `float64`, `decimal`, dates, times or durations, whose items can hold a `.`. An empty matrix value, written `;x` without `=`, is not routed, and a separator sent percent-encoded is read as one |
| Records and models | Pairs of names and values, as in `a,1,b,2`; exploded, `a=1,b=2` with the separator of the style (`.`, `/` or `;` for label, path and matrix), and in the query one name for each pair, as in `?a=1&b=2`, leaving out the operation's other query parameters, and its API key unless the model declares a property of that name. A model is built from the properties it is sent, each read by its wire name (its JSON name after `@encodedName`), and the limits of a record's values and a model's properties are checked on what is built. The names of a query are matched ignoring case, and a matrix may write an empty value without the `=`, as in `;a;b=2`. Refused: in a header or cookie, a model that extends another, has additional properties, has a default or holds a list or model, a default for the parameter, more than one exploded query record or model in an operation, and an exploded label record or model whose values can hold a `.` ([ADR 0155](/decisions/0155-bind-records-and-models-in-parameters/)). An exploded path-style list, record or model takes the rest of the route, as in `/a/b`; ASP.NET Core ranks it below a route of single segments |
| Query lists with `explode` | Repeated values, as in `?id=1&id=2`. None sent is an empty list if required, and otherwise `null` or the default |
| Cookies | From the request. One with a bare comma, as in `a,b`, is refused with 400; ASP.NET Core would otherwise read it as not sent. Send a comma as `%2C`, in lists too |
| JSON bodies | With the [generated JSON settings](/models/); allowed on `GET` and `DELETE`. A number too large for `float32` or `float64`, such as `1e400`, and `"NaN"` or `"Infinity"` for a number written as text, are refused with `400` |
| Text and byte bodies | The whole body, for operations declaring such a content type; text in the charset the request names, else UTF-8 |
| Form and XML bodies | [Turned into JSON](#form-and-xml-bodies), then read and checked as JSON is |
| File bodies | [Streamed](/files/) to your service, not read first |

Objects, nested lists, unions other than strings, other list encodings and other body formats are reported as errors.

A request or response body typed `void` is no body, and a `Content-Type` header declared beside a `void` request body is not read. `tsp-openapi3` writes such a body for a `default` response without content.

### Bodies that are not models

A body that is a single value, or a list or dictionary of values, is read and written as its `@encode` says, whether the encoding is on a scalar or on the `@body` property. Your service receives and returns the plain C# type, such as `TimeSpan[]`.

```typespec
@encode("seconds", int32) scalar Seconds extends duration;

@put op wait(@body delays: Seconds[]): Seconds[]; // [5, 90]
```

| Body | `@encode` applies to |
|---|---|
| JSON, form and XML | Dates, durations, bytes, and numbers and booleans as `string` |
| `text/plain` | The same. Bytes are Base64 or Base64url text when the spec has an `@encode`, and raw without one |
| Others, and XML alone | A body that is only `bytes` is sent as it is |

It applies in the same way to [the lines and events of a stream](/streaming/) and to [the parts of a form](/files/), where `bytes` not sent as `text/plain` are read as they are sent.

An encoding that cannot be generated is reported as [`body-encoding-not-applied`](/diagnostics/).

The served OpenAPI document differs from what is sent in one of these: a part of a multipart form that holds a list of lists, such as `HttpPart<Seconds[][]>` or `Record<Seconds[] | null>`, is described with the type the values have without their encoding, because ASP.NET Core draws the innermost schema itself.

In JSON, form and XML, a handler declares and returns such a body as `EncodedBody<T, TConverter, TWire>` from the generated `Serialization` namespace, whose `Value` is your type. So does a body of `uint8` arrays, such as `uint8[]`, which .NET would write as Base64 text instead of a list of numbers. `@typespec/openapi3` leaves out an encoding written on the `@body` property, which the served document shows.

## Form and XML bodies

A body may declare JSON, `application/x-www-form-urlencoded` and XML (`application/xml`, `text/xml` or `+xml`), in any combination. A generated reader turns form and XML bodies into JSON before they are bound, so values are written, checked and refused as in JSON. A `Content-Type` header of the operation gives your service the media type that was sent.

| Value | In a form | In XML |
|---|---|---|
| Property | A field of the property's JSON name | A child element of its XML name: the name `@name` or `@encodedName("application/xml", ...)` gives it, or its own. `@attribute` makes it an attribute, and `@ns` puts it in a namespace. The outermost element may have any name when read |
| List | The field repeated | An element of the property's name holding an element for each item (`<colors><string>red</string></colors>`), or, with `@unwrapped`, an element of the name for each item. Items repeated in elements of the property's name are read too. A list that is the whole body, or is in another list, holds an element of any name for each item |
| Text | Not applicable | An `@unwrapped` property that is not a list or model is the text of the element |
| Model or dictionary | The body's fields; one inside it is written as JSON | Child elements, named by property or key |
| Required list that is not sent | Empty | Empty |

Fields, elements and attributes the spec does not declare are ignored. XML with a document type, or with elements more than 64 below the outermost, is refused with `400`, and XML over 4 MB with `413`. Forms have the limits ASP.NET Core sets, and their field names are merged without regard to case, keeping the first spelling. Neither format can send `null`.

A response body sent only as XML is written the same way, from the JSON the generated converters make: the outermost element is named for the model, a namespace has its prefix declared on the element, and an empty list is an empty element ([ADR 0161](/decisions/0161-name-and-lay-out-xml-by-the-xml-decorators/)). `@typespec/xml` is used when your spec loads it. A response of one body that offers both JSON and XML is reported as an error. The XML is written with the generated JSON settings, not changes a host makes to the HTTP JSON options. A dictionary key is an element name, with characters XML cannot hold encoded (`bad key` is `bad_x0020_key`), and a character XML cannot carry is written as U+FFFD. An element is read by its XML name, not its JSON name.

Reported as errors: a form body that is not a model or dictionary, unions whose cases are not written alike, `@discriminated` unions, tuples and merge patches, in a form or XML body. A `string` or `bytes` body sent only as XML is read whole, as text and byte bodies are.

Any website can make a browser send a form to your server, so these operations [refuse cross-site requests](#cross-site-requests).

## Cross-site requests

A browser adds a user's cookies to a request that another site's page makes it send. In both styles, the server refuses such requests ([ADR 0140](/decisions/0140-refuse-cross-site-requests-to-forms-and-cookie-keys/), [ADR 0150](/decisions/0150-refuse-cross-site-posts-that-hold-a-cookie/)) to:

- operations that take a form, `application/x-www-form-urlencoded` or `multipart/form-data`, in whichever format a request is sent and however the caller signs in;
- requests that hold **any cookie**, to a `POST` another site can send without a form: one with no body, with a body that may be left out or be `null`, with one taking `text/plain` or a wildcard type that includes it, such as a file of any content type (`*/*`), or with one read by hand, such as bytes, which is taken without a content type. So a host that signs users in with cookies of its own is covered;
- requests that hold the cookie, to other operations a caller may sign in to with an [API key in a cookie](/authorization/#api-keys-basic-and-other-http-schemes), whatever the verb, `GET` included. A cookie of that name counts, in any case, even one sent empty or twice, or one ASP.NET Core cannot read. A request without it, such as one signed in with a token, is not judged.

A request is judged by the first of these that applies:

| Request | Result |
|---|---|
| Neither an `Origin` nor a `Sec-Fetch-Site` header, as from a client that is not a browser | Accepted |
| An `Origin` you list | Accepted |
| `Sec-Fetch-Site` of `same-origin` or `none`, such as an address typed in | Accepted |
| Any other `Sec-Fetch-Site`, `same-site` included | Refused |
| Without it, an `Origin` with the host and port of the `Host` header | Accepted, unless the origin is `http` and the request is HTTPS |
| Any other `Origin`, `null` included | Refused |

A refused request is answered with a `403` [problem](#errors), before its body is read, and the headers are logged at information level. A caller who is not signed in is answered `401` first.

Let pages of other origins call, subdomains of your site included, in settings:

```json
{
  "CrossSiteRequests": {
    "AllowedOrigins": ["https://app.example.com"]
  }
}
```

Or in code, with `CrossSiteRequestOptions` from the `Requests` namespace of the generated project:

```csharp
builder.Services.Configure<CrossSiteRequestOptions>(options =>
    options.AllowedOrigins.Add("https://app.example.com"));
```

Each entry is an origin: a scheme, host and any port, without a path. Case, a final slash and a default port, such as `:443`, make no difference, and a name beyond ASCII is matched as a browser encodes it. There are no wildcards. The app does not start with an entry that is not an origin, `null` included, or with one text in place of the list; the message names it. An entry that turns wrong in settings reloaded while the app runs matches nothing. `"Enabled": false` turns the check off for the whole API; do so only if your host guards against cross-site requests itself, such as with antiforgery tokens.

- **CORS is separate.** A page of another origin needs both a CORS policy, applied with `UseCors()` before `Use<Name>Api()`, and its origin listed here. The CORS policy is not read.
- **Behind a proxy** that changes the `Host` header, a request without `Sec-Fetch-Site`, which browsers leave out over plain HTTP and older ones always, is refused. Apply the proxy's [forwarded headers](/https/#behind-a-proxy-that-handles-https), `X-Forwarded-Host` included, or list the public origin.
- **Other operations are not judged.** A browser asks first, with a CORS preflight, before another site sends a `PUT`, `PATCH` or `DELETE`, or a `POST` that must hold JSON other than `null`. A `GET` that changes data is judged only for a cookie key, so make it a `POST`. Credentials a browser sends by itself other than cookies, such as a remembered Basic password, do not have a request judged on these `POST`s.
- A request with neither header is accepted even from a browser: a very old one, or any over plain HTTP following another site's link or image with `GET`. Serve the API over HTTPS only.
- A spec without such an operation generates none of this. The served OpenAPI document does not list the `403`.

## Validation

A request that breaks a [constraint](/models/) gets `400` with a problem listing the errors, and does not reach your service. `Add<Name>Api()` calls ASP.NET Core's `AddValidation()`, which checks parameters and bodies, including nested and derived models. One problem lists everything a request breaks: its body, its parameters, lists among them, and its cookies. A value that cannot be read at all, such as text where a number belongs, is refused without a list. A cookie without a constraint, such as an enum, is read after validation, so what is wrong with it is told only once the rest is valid. Errors are listed by the name of the C# parameter or property.

ASP.NET Core cannot check a cookie, or a body sent as text, on its own. A handler of an operation that constrains one takes a generated `<Operation>Checks` parameter, which has its checks run with the others ([ADR 0129](/decisions/0129-run-hand-checks-in-aspnet-validation/)). A test that calls such a handler can pass `new()`, as the handler checks the values it reads too.

Constraints on list items, on values in a dictionary or union, and on additional properties are checked too. Such an error is listed under the property or parameter that holds the value, and its message ends with where the value is:

```json
{
  "errors": {
    "Tags": ["The Tags field has the wrong length. At: Tags[1]."],
    "Named": ["The Name field is required. At: Named[first].Name."]
  }
}
```

One message names at most ten places.

A `null` item in a list, or value in a dictionary, is refused the same way unless the spec allows it, as `(string | null)[]` does, or it removes a value from a dictionary in a [merge patch](https://www.rfc-editor.org/rfc/rfc7396): `The Tags field must not hold null. At: Tags[1].` A `null` among a model's additional properties is refused as the JSON is read, with no errors listed. Where the cases of a union differ on whether `null` is allowed, it is accepted.

Errors of models in a list or union are listed by their own paths, such as `levels[1].Letter`; those of models in a dictionary, or in a list of lists, are listed under what holds them ([ADR 0141](/decisions/0141-check-held-constraints-with-attributes/)).

## Responses

Each handler switches over the result your service returns, and answers with ASP.NET Core's typed results:

```csharp
return result switch
{
    WidgetsReadResult.Ok found => TypedResults.Ok(found.Body),
    WidgetsReadResult.NotFound => TypedResults.NotFound(),
    null => throw new InvalidOperationException("The service returned no result."),
};
```

| Response | Answered with |
|---|---|
| JSON as `application/json` only, with a status that has a type, such as 200 or 404 | `Ok<T>`, `NotFound<T>` and so on |
| Other statuses, ranges, defaults, other JSON content types, and responses with several content types | `JsonHttpResult<T>` or `StatusCodeHttpResult` |
| Text, including numbers and dates | `ContentHttpResult` |
| Bytes | A generated `BytesHttpResult` |
| Headers | Written on the response in the same formats inputs are read in; lists are separated by commas, except `Set-Cookie`, which gets a line for each item |

More than six types are nested in `Results<>`. A body that declares several content types, such as `@header contentType: "application/json" | "application/vnd.demo+json"`, is sent as the one the request's `Accept` header prefers, by quality and then by how exactly it names the type, and as the first without a wildcard when the request says nothing or accepts none ([ADR 0164](/decisions/0164-send-the-content-type-the-request-accepts/)); the OpenAPI document names every one. Responses of one status declared separately for each content type, such as JSON and XML, are sent as the first. A string is sent as whatever text its content type names. A body in another format, or a header holding a model, is reported as an error.

## Errors

`Use<Name>Api()` sets up error handling:

| Failure | Response |
|---|---|
| A response your service returns, including `@error` models | As the spec declares, with a body or without one |
| A request that cannot be read or breaks a constraint | `400` problem |
| An unknown route, method or content type | `404`, `405` or `415` problem |
| A JSON body in a charset .NET does not know, or one in quotes | `415` problem |
| A caller who is [not signed in, or may not call](/authorization/) | `401` or `403` problem, before the request is read |
| A refused [cross-site request](#cross-site-requests) | `403` problem, before the body is read |
| An operation that is not implemented | `501` problem |
| Any other exception | `500` problem outside development, without details; in development, ASP.NET Core shows them |

These also apply to endpoints you add to the host.

A `400`, `413` or `415` for a request that cannot be read says in `detail` what was wrong, where that can be said without naming your C# types, such as `The value "n" is not valid.` or `The body cannot be read. Required properties are missing at $[1]: 'desc'.` ([ADR 0198](/decisions/0198-say-why-a-request-cannot-be-read/)). Only what the generated code or ASP.NET Core's binding says is sent: a `BadHttpRequestException` your service or middleware throws gets no `detail`. Neither does a request that ASP.NET Core or the server refuses without saying why, such as one over the size limit or of a media type the operation does not take. The exception is logged at `Debug` under the category of your root namespace, such as `"Logging": { "LogLevel": { "Widgets": "Debug" } }`. To send no detail, clear it in `CustomizeProblemDetails` of `ProblemDetailsOptions`.

For a request that reached a generated endpoint or action, a problem is sent as `application/problem+json` whatever the `Accept` header says, also where it excludes JSON, as `text/plain` or a browser's `text/html` do ([ADR 0138](/decisions/0138-send-problems-as-json-whatever-accept-says/)). This covers binding and validation errors, `401`, `403`, `501` and unhandled errors, whichever code raised them, your middleware and service included. In the `controllers` style, your output formatters, such as XML, do not change these problems. `CustomizeProblemDetails` of `ProblemDetailsOptions` applies to them, and an `IProblemDetailsWriter` you register still writes what it would have written before MVC's and this server's. In development, ASP.NET Core's developer page answers a request that accepts `text/html` with a page showing an unhandled exception.

Elsewhere, ASP.NET Core answers as it otherwise would: a problem where `Accept` allows JSON, and else plain text or no body. This is so for:

- endpoints and controllers of your own;
- an unknown address;
- the `404`, `405` and `415` for an unknown route, method or content type, even at the path of a generated route. Routing answers these itself, with no generated endpoint chosen ([ADR 0151](/decisions/0151-leave-the-problems-of-routing-as-they-are/)).

## OpenAPI

With the [`openapi` option](/options/) on, the default, `Map<Name>Api()` serves the document at `/openapi/v1.json` in development. It is ASP.NET Core's document, completed with what handlers do not show: cookies, values read as text, response headers and ranges, constraints, encodings and [how to sign in](/authorization/). Endpoints are named `<Group>_<operation>`, or the operation alone in the service namespace.

It says of the API what the spec says: the title of `@service`, the version of a versioned service, the summary, description, version and the rest of `@info`, `@externalDocs`, `@tagMetadata`, `@extension` on the service namespace or an operation, and the `@summary` of a model as its title. Where the spec gives no title or version, ASP.NET Core's stay. A document that holds several services says none of what belongs to one of them ([ADR 0195](/decisions/0195-say-what-the-spec-says-of-the-api-in-the-served-document/)).

Its paths include the [server path](#server-paths), which `@typespec/openapi3` lists under `servers` instead. `@operationId` names an operation when `@typespec/openapi` is installed.

A `@discriminated` union is described as `@typespec/openapi3` describes it: `oneOf` its cases, with a discriminator that maps each name to a case. A case in an envelope has a component named after the union and the case, such as `PetDog`.

A string enum has one schema, which lists its values without `null`. A property, or an item of a list or dictionary, typed `| null` allows `null` where it is used, as does a [merge-patch](/models/#requests-and-responses) property that can be cleared.

Some details differ from `@typespec/openapi3`. They were kept on purpose, and none changes how the server behaves ([ADR 0166](/decisions/0166-keep-the-structural-differences-of-the-served-openapi-document/)):

- Operations sharing a verb and route appear once, with the id of one of them.
- A property encoded as a duration in `int32` or `float32` shows `int64` or `double`.
- A `decimal128` or a `numeric` shows the format `decimal`.
- A `bytes` or `uint8[]` body sent as text with no `@encode` shows the format `binary`, as it is sent as the bytes it holds, where `@typespec/openapi3` writes `byte`.
- Dates in a list header show `http-date`, as the server writes them.
- A parameter or response the generated code adds writes its schema in place, where `@typespec/openapi3` refers to a component, as for an enum in a query.
- A union response is a component of its own.
- The cases of request and merge-patch copies of a discriminated union are named differently ([ADR 0122](/decisions/0122-describe-discriminated-unions-with-the-transformer/)).
- The spec's document describes the body of a merge patch of a `@discriminator` model by its base, where the served one lists each case with its discriminator ([ADR 0170](/decisions/0170-read-lists-and-describe-patches-of-a-discriminated-model/)).
- The sign-in of operations sharing a route is that of one of them.
- An optional property of a body other than a merge patch allows `null`, whatever its type.
- A parameter or header typed `| null` does not allow `null`, as it cannot carry one.
- [Constraints on held values](#validation), such as list items and dictionary values, are not described.

## Testing

A handler is a public static method. Call it with your own implementation of the service, and assert on the typed result. Handlers are [not covered by the compatibility policy](/compatibility/), so a test over HTTP lasts longer across versions:

```csharp
var response = await WidgetStoreEndpoints.ReadAsync("9", new MemoryStore(), default);

var missing = Assert.IsType<NotFound<Problem>>(response.Result);
```

An operation with one kind of result returns it directly, without `.Result`. A handler called directly is not [authorized](/authorization/): test that over HTTP. To test over HTTP, use `WebApplicationFactory<Program>` on your host and replace services with `ConfigureTestServices`. The [`widgets` sample](https://github.com/two4suited/Sheridan.Typespec.Aspnet/tree/main/samples/widgets) and [its tests](https://github.com/two4suited/Sheridan.Typespec.Aspnet/tree/main/test/dotnet/widgets.Tests) show both.

## Shared routes

Operations may share a verb and route when each pair differs in one of these:

- The value of a required query parameter or header that allows only one value, such as `@query by: "name"`, or a value written into the route, such as `?kind=a`.
- The content types of a required body, with none in common and no wildcard.

Otherwise the compile reports [`ambiguous-route`](/diagnostics/). ASP.NET Core ignores letter case, so `/Widgets` and `/widgets` are one route, as are routes that differ only in parameter names. Segments that mix text and parameters, such as `{name}.json` and `{name}.{type}`, also share a route when one path can match both; literal text that differs at the start or end keeps them apart.

A request that matches no operation gets `404`. One with a content type that none accepts gets `415`, and one with no content type, or an undeclared `+json` type where JSON is accepted, gets `404`.
