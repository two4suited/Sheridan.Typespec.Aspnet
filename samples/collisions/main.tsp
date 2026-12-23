// Types named like the framework types that generated infrastructure uses.
import "@typespec/http";
import "@typespec/http/streams";

using Http;
using Http.Streams;

@service
@useAuth(NoAuth)
namespace Collisions;

model IServiceCollection {
  a: string;
}

model JsonNumberHandling {
  b: string;
}

model JsonSerializerOptions {
  c: string;
}

model JsonNamingPolicy {
  d: duration;
}

model JsonException {
  @minLength(1) e: string;
}

model Regex {
  @pattern("^a") f: string;
}

model CultureInfo {
  @minValue(1) g: int64;
}

#suppress "sheridan-typespec-aspnet/name-collision" "This sample tests the name collision."
model IRequestContext {
  i: string;
}

#suppress "sheridan-typespec-aspnet/name-collision" "This sample tests the name collision."
model IResourceAuthorizer {
  r: string;
}

model HttpContext {
  j: string;
}

model ClaimsPrincipal {
  k: string;
}

// Named like types that the scaffolded host and tests use.
#suppress "sheridan-typespec-aspnet/name-collision" "This sample tests the name collision."
model WebApplication {
  n: string;
}

#suppress "sheridan-typespec-aspnet/name-collision" "This sample tests the name collision."
model Assert {
  o: string;
}

#suppress "sheridan-typespec-aspnet/name-collision" "This sample tests the name collision."
model ServiceCollection {
  p: string;
}

#suppress "sheridan-typespec-aspnet/name-collision" "This sample tests the name collision."
model JsonSetup {
  h: utcDateTime;
}

// Named like the namespace of the scaffolded host, `Collisions.Api`.
#suppress "sheridan-typespec-aspnet/name-collision" "This sample tests the name collision."
model Api {
  q: string;
}

// Named like the namespace of the generated streams.
#suppress "sheridan-typespec-aspnet/name-collision" "This sample tests the name collision."
model Streams {
  s: string;
}

// Namespaces whose folders the SDK would leave out, or Windows would not create.
namespace Obj {
  model Thing {
    t: string;
  }
}

namespace Aux {
  model Cable {
    u: string;
  }

  @route("/aux")
  interface Cables {
    @get list(): Cable[];
  }
}

// Namespaces named like the ones that generated code uses.
namespace System {
  model Gadget {
    l: utcDateTime;
  }
}

namespace Microsoft {
  model Gizmo {
    m: string;
  }
}

@route("/all")
interface All {
  @route("/iservicecollection") @get getIServiceCollection(): IServiceCollection;
  @route("/jsonnumberhandling") @get getJsonNumberHandling(): JsonNumberHandling;
  @route("/jsonserializeroptions") @get getJsonSerializerOptions(): JsonSerializerOptions;
  @route("/jsonnamingpolicy") @get getJsonNamingPolicy(): JsonNamingPolicy;
  @route("/jsonexception") @get getJsonException(): JsonException;
  @route("/regex") @get getRegex(): Regex;
  @route("/cultureinfo") @get getCultureInfo(): CultureInfo;
  @route("/gadget") @get getGadget(): System.Gadget;
  @route("/gizmo") @get getGizmo(): Microsoft.Gizmo;
  @route("/irequestcontext") @get getIRequestContext(): IRequestContext;
  @route("/iresourceauthorizer") @get getIResourceAuthorizer(): IResourceAuthorizer;
  @route("/httpcontext") @get getHttpContext(): HttpContext;
  @route("/claimsprincipal") @get getClaimsPrincipal(): ClaimsPrincipal;
  @route("/webapplication") @get getWebApplication(): WebApplication;
  @route("/assert") @get getAssert(): Assert;
  @route("/servicecollection") @get getServiceCollection(): ServiceCollection;
  @route("/jsonsetup") @get getJsonSetup(): JsonSetup;
  @route("/api") @get getApi(): Api;
  @route("/streams") @get getStreams(): Streams;
  @route("/thing") @get getThing(): Obj.Thing;
  @route("/lines") @get getLines(): JsonlStream<Streams>;
  @route("/upload") @post upload(
    @header contentType: "multipart/form-data",
    @multipartBody body: {
      note: HttpPart<string>;
      notes: HttpPart<string>[];
    },
  ): Microsoft.Gizmo;
  // A keyword inside the async handlers that are generated.
  @route("/await") @get getAwait(@query await: string): void;
}
