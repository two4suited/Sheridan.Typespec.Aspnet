// Compiled so that the .NET tests in test/dotnet/routes.Tests can call every route.
import "@typespec/http";

using Http;

@service
@useAuth(NoAuth)
namespace Routes;

model Widget {
  name: string;
}

@tag("Catalog")
@route("/orgs/{org}/widgets")
interface Widgets {
  @get list(@path org: string): Widget[];
  @route("/{id}") @get read(@path org: string, @path id: string): Widget;
  @route("/{id}") @delete remove(@path org: string, @path id: string): void;
  @tag("Search")
  @route("/search")
  @get
  search(@path org: string): Widget[];
  @route("/{id}:activate") @post activate(@path org: string, @path id: string): void;
  @route("/{id}") @head exists(@path org: string, @path id: string): void;
}

@route("/files")
interface Files {
  @route("/{+path}") @get download(path: string): void;
  @route("/{name}.json") @get json(@path name: string): void;
}

@route("/pages")
interface Pages {
  @route("{/page}") @get read(@path page?: string): void;
}

enum Format {
  Short: "short",
  Long: "long",
}

@route("/shared")
interface Shared {
  @sharedRoute @get byName(@query by: "name"): void;
  @sharedRoute @get byDate(@query by: "date"): void;

  @sharedRoute
  @route("/format")
  @get
  short(@header("x-format") format: Format.Short): void;
  @sharedRoute
  @route("/format")
  @get
  long(@header("x-format") format: Format.Long): void;

  @sharedRoute
  @route("/body")
  @post
  text(@header contentType: "text/plain", @body body: string): void;
  @sharedRoute
  @route("/body")
  @post
  data(@header contentType: "application/json", @body body: Widget): void;
}

@route("/documents")
interface Documents {
  @sharedRoute
  @post
  replace(@header contentType: "application/json", @body body: Widget): void;

  @sharedRoute
  @post
  merge(@header contentType: "application/merge-patch+json", @body body: Change): void;
}

model Change {
  name?: string;
}

@route("/literal?kind=a")
@sharedRoute
@get
op kindA(): void;
@route("/literal?kind=b")
@sharedRoute
@get
op kindB(): void;
