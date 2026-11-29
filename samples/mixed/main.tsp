// A spec that declares a way to sign in for some operations only. Compiled so that the .NET tests
// in test/dotnet/mixed.Tests can call it.
import "@typespec/http";

using Http;

@service
namespace Mixed;

@route("/reports")
interface Reports {
  @route("/keyed")
  @useAuth(ApiKeyAuth<ApiKeyLocation.header, "x-api-key">)
  @get
  keyed(): string[];

  @route("/plain")
  @get
  plain(): string[];
}
