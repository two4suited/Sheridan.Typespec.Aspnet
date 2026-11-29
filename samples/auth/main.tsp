// Compiled so that the .NET tests in test/dotnet/auth.Tests can sign callers in.
import "@typespec/http";
import "sheridan-typespec-aspnet";

using Http;
using AspNet;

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

  // Each rule has an operation of its own, which the tests call.
  #suppress "sheridan-typespec-aspnet/authorization-not-enforced" "Removed with issue 42."
  @route("/role")
  @requiresRole("admin", "editor")
  @get
  needsRole(): string[];

  #suppress "sheridan-typespec-aspnet/authorization-not-enforced" "Removed with issue 42."
  @route("/claim")
  @requiresClaim("tenant", "a", "b")
  @get
  needsClaim(): string[];

  #suppress "sheridan-typespec-aspnet/authorization-not-enforced" "Removed with issue 42."
  @route("/any-claim")
  @requiresClaim("badge")
  @get
  needsAnyClaim(): string[];

  #suppress "sheridan-typespec-aspnet/authorization-not-enforced" "Removed with issue 42."
  @route("/scope")
  @requiresScope("items.read", "items.all")
  @get
  needsScope(): string[];

  #suppress "sheridan-typespec-aspnet/authorization-not-enforced" "Removed with issue 42."
  @route("/named")
  @requiresPolicy("Adults", "Staff")
  @get
  needsPolicy(): string[];

  #suppress "sheridan-typespec-aspnet/authorization-not-enforced" "Removed with issue 42."
  @route("/both")
  @requiresRole("admin")
  @requiresScope("items.write")
  @get
  needsBoth(): string[];

  @route("/listed-scopes")
  @useAuth(Scoped | ApiKeyAuth<ApiKeyLocation.header, "x-api-key">)
  @get
  listedScopes(): string[];

  @route("/two")
  @useAuth([BearerAuth, ApiKeyAuth<ApiKeyLocation.header, "x-api-key">])
  @get
  needsTwo(): string[];

  @route("/open")
  @useAuth(NoAuth)
  @get
  open(): string[];

  @route("/by-password")
  @useAuth(BasicAuth)
  @get
  byPassword(): string[];
}

model Scoped is OAuth2Auth<
  [
    {
      type: OAuth2FlowType.clientCredentials;
      tokenUrl: "https://login.example.com/token";
    }
  ],
  ["items.listed"]
>;

model QueryKey is ApiKeyAuth<ApiKeyLocation.query, "key">;

model CookieKey is ApiKeyAuth<ApiKeyLocation.cookie, "session">;
