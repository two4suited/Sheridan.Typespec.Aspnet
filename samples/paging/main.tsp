import "@typespec/http";

using Http;

@service
@useAuth(NoAuth)
namespace Paging;

model Item {
  id: int32;
}

/** A page a client asks for by offset or number. */
model Page {
  @pageItems items: Item[];
  total: int32;
}

/** A page followed by a token. */
model TokenPage {
  @pageItems items: Item[];
  @continuationToken next?: string;
}

/** A page followed by links the server gives. */
model LinkPage {
  @pageItems items: Item[];
  @nextLink next?: url;
  @prevLink previous?: url;
  @firstLink first?: url;
  @lastLink last?: url;
}

/** Client-driven paging. */
@route("/client")
interface Client {
  @list
  @get
  @route("/offset")
  offset(@query @offset skip?: int32 = 0, @query("page-size") @pageSize pageSize?: int32 = 2): Page;

  @list
  @get
  @route("/numbered")
  numbered(@query @pageIndex page?: int32 = 1, @query @pageSize size?: int32 = 2): Page;

  @list
  @get
  @route("/token")
  token(@query @continuationToken token?: string): TokenPage;

  @list
  @get
  @route("/header")
  header(@header("x-token") @continuationToken token?: string): {
    @pageItems items: Item[];
    @header("x-next-token") @continuationToken next?: string;
  };
}

/** Server-driven paging. */
@route("/server")
interface Server {
  /** The links carry what the spec declares. */
  @list
  @get
  @route("/declared/{kind}")
  declared(@path kind: string, @query filter?: string, @query skip?: int32 = 0): LinkPage;

  /** The links carry a cursor of the server's own. */
  @list
  @get
  @route("/opaque")
  opaque(): LinkPage;
}
