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

  // Anyone may call these, and one who sends credentials is signed in.
  @route("/optional")
  @useAuth(NoAuth | ApiKeyAuth<ApiKeyLocation.header, "x-api-key"> | CookieKey)
  @get
  optional(): void;

  @route("/optional-two")
  @useAuth([QueryKey, CookieKey] | NoAuth)
  @get
  optionalTwo(): void;

  // Takes every name of the query but the key.
  @route("/filtered")
  @useAuth(QueryKey)
  @get
  filtered(@query(#{ explode: true }) filter?: Record<string>): void;

  @route("/sized")
  @useAuth(QueryKey)
  @get
  sized(@query(#{ explode: true }) filter?: Sized): void;

  @route("/by-cookie")
  @useAuth(CookieKey)
  @get
  byCookie(): string[];

  // Each rule has an operation of its own, which the tests call.
  @route("/role")
  @requiresRole("admin", "editor")
  @get
  needsRole(): string[];

  @route("/claim")
  @requiresClaim("tenant", "a", "b")
  @get
  needsClaim(): string[];

  @route("/any-claim")
  @requiresClaim("badge")
  @get
  needsAnyClaim(): string[];

  @route("/scope")
  @requiresScope("items.read", "items.all")
  @get
  needsScope(): string[];

  @route("/named")
  @requiresPolicy("Adults", "Staff")
  @get
  needsPolicy(): string[];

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

  // Takes values, which are not to be read or checked for a caller who may not call.
  @route("/write")
  @requiresRole("admin")
  @post
  write(@body item: Item, @query @maxValue(10) count: int32): void;

  @route("/open-cookie")
  @useAuth(NoAuth | CookieKey)
  @post
  openByCookie(): void;

  // Judged only for the cookie, as no form of another site can make a browser read it.
  @route("/open-cookie")
  @useAuth(NoAuth | CookieKey)
  @get
  readByCookie(): void;

  @route("/by-password")
  @useAuth(BasicAuth)
  @get
  byPassword(): string[];

  @route("/by-shared-key")
  @useAuth(SharedAccessKey)
  @get
  bySharedKey(): string[];
}

model Sized {
  size?: int32;
}

model Item {
  @maxLength(3) name: string;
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

// An HTTP scheme other than Bearer and Basic: its credentials are handed to a validator as sent.
model SharedAccessKey {
  type: AuthType.http;
  scheme: "SharedAccessKey";
}

model QueryKey is ApiKeyAuth<ApiKeyLocation.query, "key">;

model CookieKey is ApiKeyAuth<ApiKeyLocation.cookie, "session">;
