// Compiled so that the .NET tests in test/dotnet/auth.Tests can sign callers in.
import "@typespec/http";

using Http;

@service
@useAuth(BearerAuth)
namespace Auth;

@route("/items")
interface Items {
  @get list(): string[];

  @route("/by-header")
  @useAuth(ApiKeyAuth<ApiKeyLocation.header, "x-api-key">)
  @get
  byHeader(): string[];

  @route("/by-query")
  @useAuth(QueryKey)
  @get
  byQuery(): string[];

  @route("/by-cookie")
  @useAuth(CookieKey)
  @get
  byCookie(): string[];

  @route("/by-password")
  @useAuth(BasicAuth)
  @get
  byPassword(): string[];
}

model QueryKey is ApiKeyAuth<ApiKeyLocation.query, "key">;

model CookieKey is ApiKeyAuth<ApiKeyLocation.cookie, "session">;
