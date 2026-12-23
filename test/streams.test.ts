import { describe, expect, it } from "vitest";
import { StreamTester } from "./tester.js";
import { getFile } from "./utils.js";

const Emitter = StreamTester.emit("sheridan-typespec-aspnet");
const service = "@service @useAuth(NoAuth) namespace Demo;";
const spec = `${service}
  model Info { desc: string; }
  @events union Named {
    @Events.contentType("application/json") created: Info,
    @Events.contentType("application/json") Info,
    @Events.contentType("text/plain") @terminalEvent "[DONE]",
  }
  @route("/lines") interface Lines {
    @post send(stream: JsonlStream<Info>): void;
    @get receive(): JsonlStream<Info>;
  }
  @route("/feed") @get op feed(): SSEStream<Named>;`;

describe("streams", () => {
  it("gives a service a sequence of the lines of a request and of a response", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(spec);

    expect(diagnostics).toEqual([]);
    expect(getFile(outputs, "ILinesService.cs")).toContain(
      "global::System.Collections.Generic.IAsyncEnumerable<global::Demo.Info> body",
    );
    expect(getFile(outputs, "LinesReceiveResult.cs")).toContain(
      "Ok(global::System.Collections.Generic.IAsyncEnumerable<global::Demo.Info> Body)",
    );
    // The lines are read as the service asks, and written as it gives them.
    const routes = getFile(outputs, "LinesEndpoints.cs");
    expect(routes).toContain("Streams.JsonLines.ReadAsync<global::Demo.Info>(");
    expect(routes).toContain("Streams.JsonLines.WriteAsync");
    expect(routes).toContain("application/jsonl");
  });

  it("writes the events of a stream as a union with a case for each, and a writer", async () => {
    const [{ outputs }] = await Emitter.compileAndDiagnose(spec);

    const events = getFile(outputs, "DemoFeedEvent.cs");
    expect(events).toContain("public union DemoFeedEvent(");
    // A named case, an unnamed one that is a message, and a text that is a case without a value.
    expect(events).toContain("public sealed record Created(global::Demo.Info Data)");
    expect(events).toContain("public sealed record Message(global::Demo.Info Data)");
    expect(events).toContain("public sealed record Done");
    expect(events).toContain('WriteAsync(response, "created",');
    expect(events).toContain("WriteAsync(response, null,");
    expect(events).toContain('"[DONE]"');
    // The stream ends after the terminal event.
    expect(events).toMatch(
      /"\[DONE\]", foundCase\.Id, foundCase\.Retry, cancellationToken\);\s+return;/,
    );
    expect(getFile(outputs, "DemoFeedResult.cs")).toContain(
      "IAsyncEnumerable<global::Demo.DemoFeedEvent> Body",
    );
    expect(getFile(outputs, "Streams/Streams.cs")).toContain("class StreamHttpResult");
  });

  it("writes nothing for streams where there are none", async () => {
    const [{ outputs }] = await Emitter.compileAndDiagnose(`${service} op read(): string;`);

    expect(Object.keys(outputs).some((path) => path.endsWith("Streams.cs"))).toBe(false);
  });

  it("writes the controller's action result of a stream", async () => {
    const tester = StreamTester.emit("sheridan-typespec-aspnet", { style: "controllers" });
    const [{ outputs }] = await tester.compileAndDiagnose(spec);

    expect(getFile(outputs, "Streams/Streams.cs")).toContain("class StreamActionResult");
  });

  it("reports a stream of events sent by a client, and two of them in an operation", async () => {
    const [sent, one] = await Emitter.compileAndDiagnose(`${service}
      model Info { desc: string; }
      @events union Events1 { @Events.contentType("application/json") Info }
      @post op send(stream: SSEStream<Events1>): void;`);
    const [{ outputs }, two] = await Emitter.compileAndDiagnose(`${service}
      model Info { desc: string; }
      @events union Events1 { @Events.contentType("application/json") Info }
      model Accepted is SSEStream<Events1> { @statusCode _: 202; }
      @get op read(): SSEStream<Events1> | Accepted;`);

    expect(one.map((d) => d.code)).toContain("sheridan-typespec-aspnet/unsupported-type");
    expect(sent.outputs).toEqual({});
    expect(two.map((d) => d.code)).toContain("sheridan-typespec-aspnet/unsupported-type");
    expect(outputs).toEqual({});
  });

  it.each([
    ["Info", "a model"],
    ["string[]", "a list"],
    ["Record<string>", "a dictionary"],
    ["unknown", "a value of any type"],
    ["bytes", "bytes with no `@encode`"],
    ["Info | int32", "a union of values that are not text"],
  ])("refuses %s as the data of an event that is not JSON", async (type, what) => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      model Info { desc: string; }
      @events union E { @Events.contentType("text/plain") value: ${type} }
      @get op read(): SSEStream<E>;`);

    expect(diagnostics.map((d) => d.message).join()).toContain(`${what} as the text/plain data`);
    expect(outputs).toEqual({});
  });

  it("writes the data of an event of a JSON content type as JSON", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      model Info { desc: string; }
      @events union E { @Events.contentType("application/problem+json") item: Info }
      @get op read(): SSEStream<E>;`);

    expect(diagnostics).toEqual([]);
    expect(getFile(outputs, "DemoReadEvent.cs")).toContain("JsonValues.ToText(");
  });

  it("keeps the names of a union and of a record from the events of a stream", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      model Info { desc: string; }
      @events union E {
        @Events.contentType("application/json") value: Info,
        @Events.contentType("application/json") data: Info,
        @Events.contentType("application/json") id: Info,
        @Events.contentType("application/json") retry: Info,
      }
      @get op feed(): SSEStream<E>;`);

    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const events = getFile(outputs, "DemoFeedEvent.cs");
    expect(events).toContain("public sealed record Value2(global::Demo.Info Data)");
    expect(events).toContain("public sealed record Data2(global::Demo.Info Data)");
    expect(events).toContain("public sealed record Id2(global::Demo.Info Data)");
    expect(events).toContain("public sealed record Retry2(global::Demo.Info Data)");
  });

  it("makes a case of each protocol of a status", async () => {
    const [{ outputs }] = await Emitter.compileAndDiagnose(`${service}
      model Info { desc: string; }
      @events union E { @Events.contentType("application/json") Info }
      @get op read(): SSEStream<E> | JsonlStream<Info>;`);

    const result = getFile(outputs, "DemoReadResult.cs");
    expect(result).toContain("IAsyncEnumerable<global::Demo.DemoReadEvent>");
    expect(result).toContain("IAsyncEnumerable<global::Demo.Info>");
  });

  it("does not let a type of the spec hide the namespace of the streams", async () => {
    const [{ outputs }] = await Emitter.compileAndDiagnose(`${service}
      model Info { desc: string; }
      model Streams { x: string; }
      @route("/a") @get op read(): JsonlStream<Info>;
      @route("/b") @get op other(): Streams;`);

    expect(Object.keys(outputs).some((path) => path.endsWith("Streams/Streams.cs"))).toBe(true);
    expect(Object.keys(outputs).some((path) => /\/Streams2?\.cs$/.test(path))).toBe(true);
  });
  it("lets an event carry an id and a retry, which the writer sends", async () => {
    const [{ outputs }] = await Emitter.compileAndDiagnose(spec);

    const events = getFile(outputs, "DemoFeedEvent.cs");
    expect(events).toContain("public string? Id { get; init; }");
    expect(events).toContain("public global::System.TimeSpan? Retry { get; init; }");
    expect(events).toContain("foundCase.Id, foundCase.Retry, cancellationToken");
    expect(getFile(outputs, "Streams/Streams.cs")).toContain('text.Append("retry: ")');
  });

  it("reads and writes encoded lines and events with the converter of the encoding", async () => {
    const [{ outputs }, diagnostics] = await Emitter.compileAndDiagnose(`${service}
      @encode("seconds", int32) scalar Seconds extends duration;
      @encode("ISO8601") scalar Iso extends duration;
      @encode(string) scalar TextByte extends uint8;
      @events union E {
        @Events.contentType("application/json") waits: Seconds[],
        @Events.contentType("text/plain") text: Seconds,
        @Events.contentType("text/plain") wait: Iso,
      }
      @route("/a") @post op lines(stream: JsonlStream<Seconds[]>): JsonlStream<TextByte[]>;
      @route("/b") @get op feed(): SSEStream<E>;`);

    expect(diagnostics).toEqual([]);
    const json = "global::Demo.Serialization";
    const seconds = `${json}.WholeSecondsDurationConverter`;
    const endpoints = getFile(outputs, "DemoEndpoints.cs");
    expect(endpoints).toMatch(
      new RegExp(`JsonLines.ReadAsync<.*AdditionalJson.With<${seconds}>.Options`),
    );
    expect(endpoints).toContain(
      `With<${json}.ArrayItemsConverter<byte, ${json}.NumberTextConverter<byte>>>.Options`,
    );
    const events = getFile(outputs, "DemoFeedEvent.cs");
    expect(events).toContain(`ToText(foundCase.Data, ${json}.AdditionalJson.With<${seconds}>`);
    expect(events).toContain(`Write<global::System.TimeSpan, ${seconds}>(foundCase.Data)`);
    expect(events).toContain("Write<global::System.TimeSpan>(foundCase.Data)");
  });

  it.each([
    ["a line", "@post op r(stream: JsonlStream<S[]>): void;"],
    [
      "an event",
      `@events union E { @Events.contentType("application/json") a: S[] }
       @get op r(): SSEStream<E>;`,
    ],
  ])("warns of an encoding of %s that cannot be generated", async (_, code) => {
    const [, diagnostics] = await Emitter.compileAndDiagnose(
      `${service} @encode("custom") scalar S extends duration; ${code}`,
    );

    expect(diagnostics.map((d) => d.code)).toEqual([
      "sheridan-typespec-aspnet/body-encoding-not-applied",
    ]);
  });

  it("describes the events of a stream in the document with an itemSchema", async () => {
    const [{ outputs }] = await Emitter.compileAndDiagnose(spec);

    const documentation = getFile(outputs, "DemoEndpoints.cs");
    expect(documentation).toContain('DocumentedEvent("created"');
    expect(documentation).toContain("DocumentedEvent(null, typeof(");
    expect(documentation).toContain('"[DONE]")');
  });
});
