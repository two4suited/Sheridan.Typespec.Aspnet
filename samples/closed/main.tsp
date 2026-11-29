// A spec that says nothing of authentication, so its host brings the way to sign in. Compiled so
// that the .NET tests in test/dotnet/closed.Tests can call it.
import "@typespec/http";
import "sheridan-typespec-aspnet";

using Http;
using AspNet;

@service
namespace Closed;

@route("/notes")
interface Notes {
  @get list(): string[];

  @route("/admin")
  @requiresRole("admin")
  @get
  administer(): string[];

  @route("/open")
  @useAuth(NoAuth)
  @get
  open(): string[];
}
