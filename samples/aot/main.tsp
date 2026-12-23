// A Minimal API server for Native AOT, with `aot: true`. `compile:samples` publishes it with
// PublishAot, runs the native binary and checks what it answers.
import "@typespec/http";
import "@typespec/http/streams";
import "@typespec/events";
import "@typespec/sse";
import "sheridan-typespec-aspnet";

using Http;
using Http.Streams;
using Events;
using SSE;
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

// What a native binary must read and write by other means than reflection.
model Part {
  @maxLength(2) code: string;
}

model Bin {
  parts: Record<Part>;
}

@discriminator("kind")
model Animal {
  kind: string;
  name: string;
}

model Cat extends Animal {
  kind: "cat";
  lives: int32;
}

model Dog extends Animal {
  kind: "dog";
  bark?: string;
}

model Text {
  text: string;
}

model Number {
  number: int32;
}

@discriminated
union Entry {
  text: Text,
  number: Number,
}

@encode("seconds", int32)
scalar Seconds extends duration;

@events
union Feed {
  @Events.contentType("application/json")
  changed: Part,

  @Events.contentType("text/plain")
  @terminalEvent
  "[DONE]",
}

/** A second model named Part, in another namespace, patched like the first. */
namespace Other {
  model Part {
    @maxLength(3) label?: string;
    count: int32;
  }
}

model Holder {
  part: Part;
  other: Other.Part;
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

  /** A merge patch, whose properties are absent, set or cleared. */
  @patch(#{ implicitOptionality: false })
  @route("/{id}")
  change(@path id: string, @body patch: MergePatchUpdate<Widget>): void;

  /** Merge patches of two models of one name, whose wrappers must each be named. */
  @patch(#{ implicitOptionality: false })
  @route("/{id}/holder")
  changeHolder(@path id: string, @body patch: MergePatchUpdate<Holder>): void;

  /** A merge patch of the model in the other namespace. */
  @patch(#{ implicitOptionality: false })
  @route("/{id}/other")
  changeOther(@path id: string, @body patch: MergePatchUpdate<Other.Part>): void;

  /** A list in the query, a header, and a value that is read from the path. */
  @route("/find")
  @get
  find(@query tags?: string[], @header("x-trace") trace?: string): Widget[];
}

@route("/others")
interface Others {
  /** A model held in a dictionary, which the checks of a constraint must reach. */
  @route("/bins")
  @post
  bin(@body bin: Bin): void;

  /** A hierarchy told apart by a property. */
  @route("/animals")
  @post
  animal(@body animal: Animal): Animal;

  /** A union of models. */
  @route("/entries")
  @post
  entry(@body entry: Entry): Entry;

  /** Lines of JSON, given as the service has them. */
  @route("/lines")
  @get
  lines(): JsonlStream<Part>;

  /** Server-sent events. */
  @route("/feed")
  @get
  feed(): SSEStream<Feed>;

  /** A form of parts: a value, a model, a file and a part that repeats. */
  @route("/forms")
  @post
  form(
    @header contentType: "multipart/form-data",
    @multipartBody parts: {
      title: HttpPart<string>;
      part: HttpPart<Part>;
      picture: HttpPart<File>;
      tags?: HttpPart<string>[];
      waits?: HttpPart<Seconds[]>;
      manyByName?: HttpPart<Record<uint8[]>>[];
      deepByName?: HttpPart<Record<uint8[][]>>;
    },
  ): void;

  /** A body whose values are written as seconds. */
  @route("/timeouts")
  @put
  timeouts(@body timeouts: Seconds[]): Seconds[];
}
