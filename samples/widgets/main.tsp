// A small service from end to end. The tests in test/dotnet/widgets.Tests start the scaffolded
// host, and call its handlers on their own.
import "@typespec/http";

using Http;

@service
@useAuth(NoAuth)
namespace Widgets;

model Widget {
  @visibility(Lifecycle.Read) id: string;
  @minLength(1) @maxLength(20) name: string;
  @minValue(0) weight: int32;
}

@error
model Problem {
  message: string;
}

model Missing {
  @statusCode status: 404;
  @body problem: Problem;
}

@route("/widgets")
interface WidgetStore {
  @get list(@query @minValue(1) limit?: int32 = 10): Widget[];
  @get read(@path id: string): Widget | Missing;

  @post create(@body widget: Widget): {
    @statusCode status: 201;
    @header location: string;
    @body created: Widget;
  };

  @put replace(@path id: string, @body widget: Widget): Widget | Missing;

  @delete remove(@path id: string):
    | {
        @statusCode status: 204;
      }
    | Missing;
}
