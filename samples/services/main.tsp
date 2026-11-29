// Compiled so that the .NET tests in test/dotnet/services.Tests can implement the interfaces.
import "@typespec/http";

using Http;

@service
@useAuth(NoAuth)
namespace Services;

model Widget {
  @visibility(Lifecycle.Read) id: string;
  name: string;
}

@error
model Problem {
  message: string;
}

enum Order {
  Name,
  Created,
}

/** Operations on <widgets>. */
@route("/widgets")
interface Widgets {
  /** Reads one widget. */
  @get
  read(
    /** The widget's identifier. */
    @path id: string,

    @query limit?: int32,
    @query order?: Order = Order.Name,
    @header `if-match`?: string,
    @query since?: utcDateTime,
    @query tags?: string[],
  ):
    | {
        @body body: Widget;
        @header etag: string;
        @header("x-count") count?: int32;
      }
    | {
        @statusCode status: 404;
        @body error: Problem;
      }
    | {
        @statusCode status: 409;
        @body error: Problem;
      };

  @post create(
    /** The new widget. */
    @body widget: Widget,
  ):
    | {
        @statusCode status: 201;
        @header location: url;
        @body created: Widget;
      }
    | {
        @statusCode
        @minValue(400)
        @maxValue(499)
        status: int32;

        @body error: Problem;
      }
    | Problem;

  @route("/{id}") @delete remove(@path id: string): void;

  @route("/search") @post search(
    text: string,
    #suppress "sheridan-typespec-aspnet/name-collision" "This sample tests the name collision."
    @header cancellationToken?: string,
    @query class?: string,
  ):
    | Widget[]
    | {
        @statusCode status: 200;
        @header body: string;
        @body names: string[];
      };

  #deprecated "use read"
  @route("/old") @get old(): Widget;

  @route("/patch/{id}") @patch update(
    @path id: string,
    @body patch: MergePatchUpdate<Widget>,
  ): Widget;
}

namespace Parts {
  @route("/parts") @get op list(@query body?: string): string[];
}

@route("/health") @get op health(): void;

@route("/maybe")
@get
op maybe(): {
  /** What was found, if anything. */
  @body found?: Widget;

  /** When it was read. */
  @header("x-read") read: utcDateTime;

  @header("x-note") note?: string;
};
