// Compiled so that the .NET tests in test/dotnet/auth.Tests can sign callers in.
import "@typespec/http";

using Http;

@service
@useAuth(BearerAuth)
namespace Auth;

@route("/items")
interface Items {
  @get list(): string[];
}
