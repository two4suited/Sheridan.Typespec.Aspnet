// Two services that name their schemes alike, which a host can configure together or apart.
// Compiled so that the .NET tests in test/dotnet/separate.Tests can call them.
import "@typespec/http";

using Http;

model Key is ApiKeyAuth<ApiKeyLocation.header, "x-api-key">;

@service
@useAuth(BearerAuth | Key | BasicAuth)
namespace Shop {
  @route("/orders")
  interface Orders {
    @get list(): string[];

    @route("/both")
    @useAuth([BearerAuth, Key])
    @get
    both(): string[];

    @route("/open")
    @useAuth(NoAuth | Key)
    @get
    open(): string[];
  }
}

@service
@useAuth(BearerAuth | Key | BasicAuth)
namespace Back.Office {
  @route("/users")
  interface Users {
    @get list(): string[];

    // A scheme no other service names, which is this service's own already.
    @route("/audit")
    @useAuth(ApiKeyAuth<ApiKeyLocation.header, "x-audit-key">)
    @get
    audit(): string[];

    @route("/open")
    @useAuth(NoAuth | Key)
    @get
    open(): string[];
  }
}
