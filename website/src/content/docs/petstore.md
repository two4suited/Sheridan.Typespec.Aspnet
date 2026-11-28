---
title: "Example: Petstore"
description: Generate an ASP.NET Core server from the Swagger Petstore, and run it.
---

[`samples/petstore`](https://github.com/two4suited/Sheridan.Typespec.Aspnet/blob/main/samples/petstore/main.tsp) is the [Swagger Petstore](https://petstore3.swagger.io/) in TypeSpec, with its 19 operations for pets, orders and users. This page turns it into server code. The commands run from a clone of the repository, and need Node.js 22 or later and the .NET 11 SDK.

## From OpenAPI to TypeSpec

The spec was converted from version 1.0.27 of the Petstore's [OpenAPI document](https://petstore3.swagger.io/api/v3/openapi.json) with `tsp-openapi3`, which comes with `@typespec/openapi3`:

```bash
curl -o openapi.json https://petstore3.swagger.io/api/v3/openapi.json
```

```bash
npx tsp-openapi3 openapi.json --output-dir petstore
```

The live document may be newer than 1.0.27. The emitter rejects parts of that output, so the sample differs from it:

| Changed by hand | Why |
|---|---|
| `addPet`, `updatePet`, `placeOrder`, `createUser` and `updateUser` accept only JSON. The source also accepts XML and form data | A body with several content types is reported as [`unsupported-type`](/diagnostics/) ([issue 123](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/123)) |
| The default error responses declare no body | The converter writes `@body body: void`, which is reported the same way ([issue 124](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/124)) |

The converter also leaves out the security schemes, OAuth 2 and an API key. The emitter does not generate [authorization](/authorization/) yet either, so the server does not authenticate anyone.

Responses the spec offers as both JSON and XML are [sent as the first](/minimal-api/), which is JSON except for `loginUser`: it sends its string labelled `application/xml`.

## The spec

```typespec
/** Returns a single pet. */
@tag("pet")
@route("/pet/{petId}")
@get
@summary("Find pet by ID.")
op getPetById(
  /** ID of pet to return */
  @path petId: int64,
):
  | Pet
  | {
      @header contentType: "application/xml";
      @body body: Pet;
    }
  | BadRequestResponse
  | NotFoundResponse
  | GeneratedHelpers.DefaultResponse<Description = "Unexpected error">;
```

## Generate the server

```bash
npm ci
```

```bash
npm run build
```

```bash
npx tsp compile samples/petstore --emit sheridan-typespec-aspnet --output-dir tsp-output/petstore --option sheridan-typespec-aspnet.host-output-dir="$PWD/tsp-output/petstore/server" --option sheridan-typespec-aspnet.mocks=true
```

The repository runs the emitter it has just built. In a project of your own, [install it from npm](/quick-start/).

| Folder under `tsp-output/petstore/` | Contents |
|---|---|
| `sheridan-typespec-aspnet/SwaggerPetstoreOpenAPI30.Generated/` | Models, the service interface, a [result type](/service-layer/) for each operation, and the [routes](/minimal-api/). Rewritten on each compile |
| `server/SwaggerPetstoreOpenAPI30.Api/` | `Program.cs` and the service you write, created only when missing |

[`mocks`](/options/) fills the new service with sample data. Without it, each operation answers `501 Not Implemented` until you write it.

## What is generated

Each model is a record. This is `Pet`, with its attributes and some properties left out:

```csharp
public sealed record Pet
{
    public long? Id { get; init; }
    public required string Name { get; init; }
    public required string[] PhotoUrls { get; init; }
    public PetStatus? Status { get; init; }
}
```

Your service implements one interface, `ISwaggerPetstoreOpenAPI30Service`. Each method returns a type holding only the responses the spec declares: for `getPetById`, `Ok`, `BadRequest`, `NotFound` and `Default`. A mock looks like this, with namespaces shortened:

```csharp
public Task<SwaggerPetstoreOpenAPI30GetPetByIdResult> GetPetByIdAsync(
    long petId,
    CancellationToken cancellationToken) =>
    Task.FromResult<SwaggerPetstoreOpenAPI30GetPetByIdResult>(
        new SwaggerPetstoreOpenAPI30GetPetByIdResult.Ok(
            Body: SamplePet()));
```

The generated handler reads the request, calls your method and turns the result into an HTTP response. To implement the Petstore, replace the mocks in `server/SwaggerPetstoreOpenAPI30.Api/Services/`.

## Run it

```bash
dotnet run --project tsp-output/petstore/server/SwaggerPetstoreOpenAPI30.Api -- --urls http://127.0.0.1:5198
```

In another terminal:

```bash
curl -i http://127.0.0.1:5198/pet/1
```

The server answers `200` with `{"name":"string","photoUrls":["string"]}`. These invalid requests get `400` and do not reach your service:

| Request | What is wrong |
|---|---|
| `GET /pet/abc` | The ID is not a number |
| `GET /pet/findByStatus?status=lost` | `lost` is not a status |
| `POST /pet` with the JSON `{"name":"doggie"}` | `photoUrls` is required |

To send that last request:

```bash
curl -i -H "Content-Type: application/json" -d '{"name":"doggie"}' http://127.0.0.1:5198/pet
```

A comma-separated status, such as `status=pending,sold`, is wrongly accepted ([issue 122](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/122)).

The routes start at the root. The spec's `@server("/api/v3")` does not add a prefix, so `/api/v3/pet/1` answers `404` ([issue 125](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/125)).
