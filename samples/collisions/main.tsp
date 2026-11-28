// Types named like the framework types that generated infrastructure uses.
import "@typespec/http";

using Http;

@service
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

model JsonSetup {
  h: utcDateTime;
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
  @route("/jsonsetup") @get getJsonSetup(): JsonSetup;
}
