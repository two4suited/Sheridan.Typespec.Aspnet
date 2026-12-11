// A Minimal API server for Native AOT, with `aot: true`. `compile:samples` publishes it with
// PublishAot, runs the native binary and checks what it answers.
import "@typespec/http";
import "sheridan-typespec-aspnet";

using Http;
using AspNet;

@service
@useAuth(NoAuth)
namespace Aot;

enum Kind {
  small,
  large,
}

model Widget {
  id: string;
  @minLength(1) @maxLength(20) name: string;
  @minValue(0) weight: int32;
  kind: Kind;
  tags?: string[];
  labels?: Record<string>;
}

@error
model Problem {
  message: string;
}

@route("/widgets")
interface Widgets {
  @get list(@query @minValue(1) limit?: int32 = 10): Widget[];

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
