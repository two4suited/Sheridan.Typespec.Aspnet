// Streams of JSON Lines and of server-sent events. Compiled so that the .NET tests in
// test/dotnet/streams.Tests can call them.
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
namespace Live;

model Info {
  desc: string;
}

model Code {
  @minLength(3)
  code: string;
}

model Count {
  lines: int32;
}

@events
union Unnamed {
  @Events.contentType("application/json")
  Info,
}

@events
union Named {
  @Events.contentType("application/json")
  created: Info,

  @Events.contentType("application/json")
  delta: Info,

  @Events.contentType("text/plain")
  @terminalEvent
  "[DONE]",
}

@events
union Readings {
  @Events.contentType("application/json")
  small: uint8[],

  @Events.contentType("application/json")
  byName: Record<uint8[]>,
}

@route("/lines")
interface Lines {
  /** Takes lines, and says how many. */
  @route("send")
  @post
  send(stream: JsonlStream<Info>): Count;

  /** Takes lines whose values have a constraint, which is not checked. */
  @route("codes")
  @post
  codes(stream: JsonlStream<Code>): Count;

  /** Gives back each line as it arrives. */
  @route("echo")
  @post
  echo(stream: JsonlStream<Info>): JsonlStream<Info>;

  /** Gives back lines that are each a list of small numbers. */
  @route("numbers")
  @post
  numbers(stream: JsonlStream<uint8[]>): JsonlStream<uint8[]>;

  /** Gives lines. */
  @route("receive")
  @get
  receive(): JsonlStream<Info>;

  /** Gives lines for as long as the client stays. */
  @route("endless")
  @get
  endless(): JsonlStream<Info>;
}

@route("/events")
interface Feeds {
  @route("unnamed")
  @get
  unnamed(): SSEStream<Unnamed>;

  @route("named")
  @get
  named(): SSEStream<Named>;

  /** Gives events for as long as the client stays. */
  @route("endless")
  @get
  endless(): SSEStream<Named>;

  /** Gives events with an id and a retry, from the one after that a client last saw. */
  @route("resume")
  @get
  resume(@header("Last-Event-ID") lastEventId?: string): SSEStream<Unnamed>;

  /** Gives events whose data holds lists of small numbers. */
  @route("readings")
  @get
  readings(): SSEStream<Readings>;
}
