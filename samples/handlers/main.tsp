// A spec served with `service-style: handlers`: one handler interface for each operation. Compiled
// so that the .NET tests in test/dotnet/handlers.Tests can call it.
import "@typespec/http";
import "sheridan-typespec-aspnet";

using Http;
using AspNet;

@service
@useAuth(NoAuth)
namespace Handlers;

model Widget {
  id: string;
  name: string;
}

model Problem {
  message: string;
}

@route("/widgets")
interface Widgets {
  /** Reads one widget. */
  @get read(@path id: string):
    | Widget
    | {
        @statusCode _: 404;
        @body body: Problem;
      };

  @post create(@body widget: Widget): {
    @statusCode _: 201;
    @body body: Widget;
  };
}

@route("/ping")
@get
op ping(): {
  @statusCode _: 204;
};
