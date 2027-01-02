import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

const Emitter = HttpTester.emit("sheridan-typespec-aspnet");
const service = "@service namespace Demo; model Widget { name: string; }";

async function emit(code: string, options?: Record<string, unknown>) {
  const tester = options ? HttpTester.emit("sheridan-typespec-aspnet", options) : Emitter;
  const [{ outputs }, diagnostics] = await tester.compileAndDiagnose(`${service} ${code}`);
  const found = diagnostics.map((d) => d.code.replace("sheridan-typespec-aspnet/", ""));
  return { outputs, found };
}

describe("endpoints", () => {
  it("groups the routes of an interface under what they share", async () => {
    const { outputs } = await emit(`
      @route("/orgs/{org}/widgets") interface Widgets {
        @get list(@path org: string): Widget[];
        @route("/{id}") @get read(@path org: string, @path id: string): Widget;
      }
    `);

    await expect(getFile(outputs, "WidgetsEndpoints.cs")).toMatchFileSnapshot(
      "snapshots/WidgetsEndpoints.cs",
    );
    expect(getFile(outputs, "DemoApiExtensions.cs")).toContain(
      "global::Demo.WidgetsEndpoints.MapWidgetsEndpoints(api);",
    );
    expect(Object.keys(outputs)).not.toContain("Demo.Generated/Routing/RequestSelector.cs");
  });

  it.each([
    ['@route("/a/{+rest}") op read(rest: string): void;', '"/{**rest}"'],
    ['@route("/a{/page}") op read(page?: string): void;', '"/{page?}"'],
    ['@route("/a?x=1") op read(): void;', 'MapGroup(api, "/a")'],
    ['@route("/a/{x}.{y}") op read(x: string, y: string): void;', '"/a/{x}.{y}"'],
    ['@route("/a{.ext}") op read(@path ext: string): void;', '"/a.{ext}"'],
    ['@route("/a{.x,y}") op read(@path x: string, @path y: string): void;', '"/a.{x}.{y}"'],
    ['@route("/a{;m}") op read(@path m: string): void;', '"/a;m={m}"'],
    ['@route("/a{;m*}") op read(@path m: string[]): void;', '"/a;m={m}"'],
    ['@route("/a{;x,y}") op read(@path x: string, @path y: string): void;', '"/a;x={x};y={y}"'],
    ['@route("/a{;y*,x}") op read(@path y: string[], @path x: string): void;', '"/a;y={y};x={x}"'],
    ['@route("/a{.x,y}") op read(@path x: string, @path y: string[]): void;', '"/a.{x}.{y}"'],
    ['@route("/a{.x*}") op read(@path x: int32[]): void;', '"/a.{x}"'],
    ['@route("/a{.x}") op read(@path x: float64[]): void;', '"/a.{x}"'],
    // An exploded record or model has no name of its own to write.
    ['@route("/a{;m*}") op read(@path m: Record<int32>): void;', '"/a;{m}"'],
    ['@route("/a{;m}") op read(@path m: Record<int32>): void;', '"/a;m={m}"'],
    ['@route("/a{.m*}") op read(@path m: Record<int32>): void;', '"/a.{m}"'],
    // Each part of an exploded path-style value is a segment of its own.
    ['@route("/a{/p*}") op read(@path p: int32[]): void;', '"/{**p}"'],
    ['@route("/a{/p*}") op read(@path p: Record<int32>): void;', '"/{**p}"'],
    ['@route("/a{/p}") op read(@path p: Record<int32>): void;', '"/a/{p}"'],
    ['@route("/a{/p*}") op read(@path p: string): void;', '"/a/{p}"'],
    // The name is decoded once: "%2541" is the name "m%41", not "mA".
    ['@route("/a{;m%2541}") op read(@path `m%41`: string): void;', ";m%41={m%41}"],
  ])("maps the route of %s", async (code, expected) => {
    const { outputs, found } = await emit(`interface Parts { ${code} }`);

    expect(found).toEqual([]);
    expect(getFile(outputs, "PartsEndpoints.cs")).toContain(expected);
  });

  it.each([
    '@route("/a{#m}") op read(@path m: string): void;',
    '@route("/a{.ext}") op read(@path ext?: string): void;',
    '@route("/a{;m}") op read(@path m?: string): void;',
    '@route("/a/{x}{y}") op read(x: string, y: string): void;',
    '@route("/a{/page}/b") op read(page?: string): void;',
    // ASP.NET Core matches the parts of a segment from the right, so an exploded list that is not
    // the first splits wrongly.
    '@route("/a{;x,y*}") op read(@path x: string, @path y: string[]): void;',
    '@route("/a{.x,y*}") op read(@path x: string, @path y: string[]): void;',
    '@route("/a/{x}-{.y*}") op read(@path x: string, @path y: string[]): void;',
    '@route("/a{.x,y*}") op read(@path x: string, @path y: Record<int32>): void;',
    '@route("/a{/p*}/b") op read(@path p: Record<int32>): void;',
    '@route("/a/{+rest}/b") op read(rest: string): void;',
    '@route("/a/v{+rest}") op read(rest: string): void;',
  ])("writes nothing for %s", async (code) => {
    const { outputs, found } = await emit(`interface Parts { ${code} }`);

    expect(found).toContain("unsupported-route");
    expect(outputs).toEqual({});
  });

  it.each([
    "float32[]",
    "float64[]",
    "float[]",
    "decimal[]",
    "numeric[]",
    "utcDateTime[]",
    "offsetDateTime[]",
    "plainTime[]",
    "duration[]",
  ])("refuses an exploded label list of %s, whose items can hold a dot", async (type) => {
    const { outputs, found } = await emit(
      `interface Parts { @route("/a{.x*}") op read(@path x: ${type}): void; }`,
    );

    expect(found).toContain("unsupported-type");
    expect(outputs).toEqual({});
  });

  it.each([
    '@route("/a{.x}") op read(@path x: float64[]): void;',
    '@route("/a{.x*}") op read(@path x: int32[]): void;',
    '@route("/a{.x*}") op read(@path x: string[]): void;',
  ])("reads a label list that holds no dot in %s", async (code) => {
    const { found } = await emit(`interface Parts { ${code} }`);

    expect(found).toEqual([]);
  });

  it.each([
    [
      "nothing",
      '@sharedRoute @get a(@query x?: "1"): void; @sharedRoute @get b(@query x?: "2"): void;',
    ],
    [
      "an equal value",
      '@sharedRoute @get a(@query x: "1"): void; @sharedRoute @get b(@query x: "1"): void;',
    ],
    [
      "different parameters",
      '@sharedRoute @get a(@query x: "1"): void; @sharedRoute @get b(@query y: "2"): void;',
    ],
    [
      "the name of a parameter",
      '@route("/{x}") @get a(x: string): void; @route("/{y}") @delete c(y: string): void; @route("/{z}") @get b(z: string): void;',
    ],
    [
      "the text of a segment",
      '@route("/{x}.json") @get a(x: string): void; @route("/{y}.{z}") @get b(y: string, z: string): void;',
    ],
    ["letter case", '@route("/B") @get a(): void; @route("/b") @get b(): void;'],
  ])("reports operations differing only in %s", async (_, code) => {
    const { found } = await emit(`@route("/s") interface Shared { ${code} }`);

    expect(found).toContain("ambiguous-route");
  });

  // ASP.NET Core ranks a catch-all below a route of single segments, so it never clashes (ADR 0151).
  it("accepts a catch-all beside routes it ranks below", async () => {
    const { found } = await emit(`
      interface Parts {
        @route("/a{/p*}") @get a(@path p: int32[]): void;
        @route("/b/{id}") @get b(@path id: string): void;
        @route("/a/{id}") @get d(@path id: string): void;
        @route("/c") @get c(): void;
      }
    `);

    expect(found).toEqual([]);
  });

  it("accepts segments whose literal text differs", async () => {
    const { found } = await emit(`
      interface Parts {
        @route("/{x}.json") @get a(x: string): void;
        @route("/{x}.xml") @get b(x: string): void;
      }
    `);

    expect(found).toEqual([]);
  });

  it("tells shared operations apart by content type", async () => {
    const { outputs, found } = await emit(`
      @route("/s") interface Shared {
        @sharedRoute @post a(@header contentType: "text/plain", @body body: string): void;
        @sharedRoute @post b(@header contentType: "application/json", @body body: Widget): void;
      }
    `);

    expect(found).toEqual([]);
    const written = getFile(outputs, "SharedEndpoints.cs");
    expect(written).toContain('AcceptsMetadata(new string[] { "text/plain", "application/json" }');
    expect(written).not.toContain('RequiredValue(true, "Content-Type"');
    expect(getFile(outputs, "DemoApiExtensions.cs")).toContain("RequestSelector>()");
  });

  it("tells a union sent as JSON from a text body of a shared route", async () => {
    const { outputs, found } = await emit(`
      model Dog { bark: string; }
      @discriminated union Wrapped { dog: Dog, text: string }
      @route("/s") interface Shared {
        @sharedRoute @post a(@body body: Wrapped): void;
        @sharedRoute @post b(@header contentType: "text/plain", @body body: string): void;
      }
    `);

    expect(found).toEqual([]);
    expect(getFile(outputs, "SharedEndpoints.cs")).toContain(
      'AcceptsMetadata(new string[] { "application/json", "text/plain" }',
    );
  });

  it("repeats the tags of a group on an operation that adds its own", async () => {
    const { outputs } = await emit('@tag("A") interface Parts { @tag("B") @get read(): void; }');

    const written = getFile(outputs, "PartsEndpoints.cs");
    expect(written).toContain('WithTags(group, "A")');
    expect(written).toContain('WithTags(endpoint0, "A", "B")');
  });

  it("numbers an endpoint class named like a model", async () => {
    const { outputs, found } = await emit(
      "model PartsEndpoints { a: string } interface Parts { @get read(): PartsEndpoints; }",
    );

    expect(found).toContain("name-collision");
    expect(getFile(outputs, "PartsEndpoints2.cs")).toContain("MapPartsEndpoints2(");
  });
});

describe("binding", () => {
  it.each([
    "op read(@query filter: Record<string[]>): void;",
    "op read(@header filter: Record<int32>): void;",
    "op read(@cookie filter: Record<int32>): void;",
    "op read(@query filter: { a: string; b?: int32 = 2 }): void;",
    "op read(@query filter: { a: string[] }): void;",
    "op read(@query filter: { a: string; ...Record<string> }): void;",
    "op read(@query filter: { a: { b: string } }): void;",
    "op read(@query filter?: Record<int32> = #{ a: 1 }): void;",
    // Exploded, each would read every name of the query.
    '@route("/a{?x*,y*}") op read(@query x: { a: string }, @query y: Record<int32>): void;',
    '@route("/a{.x*}") op read(@path x: Record<float64>): void;',
    '@route("/a{.x*}") op read(@path x: Record<utcDateTime>): void;',
    '@route("/a{.x*}") op read(@path x: { a: string; b: decimal }): void;',
    "op read(@query either: string | int32): void;",
    "op read(@query nested: string[][]): void;",
    "op read(@header @encode(ArrayEncoding.newlineDelimited) ids: string[]): void;",
    '@post op send(@header contentType: "application/x-www-form-urlencoded", @body body: string[]): void;',
    '@post op send(@header contentType: "application/xml", @body body: Widget | { id: string }): void;',
    '@post op send(@header contentType: "application/json" | "text/csv", @body body: Widget): void;',
  ])("writes nothing for %s", async (code) => {
    const { outputs, found } = await emit(`interface Parts { ${code} }`);

    expect(found).toContain("unsupported-type");
    expect(outputs).toEqual({});
  });

  it("accepts an exploded label record of values that hold no dot", async () => {
    const { found } = await emit(`
      interface Parts {
        @route("/a{.x*}") @get a(@path x: Record<int32>): void;
        @route("/b{.x*}") @get b(@path x: { @encode("unixTimestamp", int32) at: utcDateTime }): void;
      }
    `);

    expect(found).toEqual([]);
  });

  it("checks the values of a record and the properties of a model where they are built", async () => {
    const { outputs, found } = await emit(`
      @maxValue(10) scalar small extends int32;
      model Named { @minLength(2) name: string; }
      interface Parts {
        @route("/a") @get a(@query rec: Record<small>): void;
        @route("/b") @get b(@query named: Named): void;
      }
    `);

    expect(found).toEqual([]);
    const written = getFile(outputs, "PartsEndpoints.cs");
    // Not left on the text, where no handler's attribute can judge a built value.
    expect(written).toContain("Parameters.Check<");
    expect(written).toContain("ModelsWithinAttribute() { Top = true }");
    expect(written).toContain("NumberRangeAttribute");
  });

  it("reads the query names of a record as the rest of the query is, ignoring case", async () => {
    const { outputs } = await emit('@route("/a{?x*}") op read(@query x: Record<int32>): void;');

    expect(getFile(outputs, "Requests/Parameters.cs")).toContain(
      "new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)",
    );
  });

  it("reads a literal query name with an escape that is not one", async () => {
    const { found } = await emit(
      '@route("/a?%zz=1{&x*}") op read(@query x: Record<string>): void;',
    );

    expect(found).toEqual([]);
  });

  it("turns form and XML bodies into JSON before binding them", async () => {
    const { outputs, found } = await emit(`
      interface Parts {
        @post send(
          @header contentType: "application/json" | "application/xml" | "application/x-www-form-urlencoded",
          @body body: Widget,
        ): void;
      }
    `);

    expect(found).toEqual([]);
    const written = getFile(outputs, "PartsEndpoints.cs");
    expect(written).toContain("Requests.BodyFormats.Accept(");
    expect(written).toContain(
      'new string[] { "application/xml", "application/x-www-form-urlencoded" }',
    );
    expect(written).toContain("BodyFormats.SentType(");
    expect(getFile(outputs, "Requests/BodyFormats.cs")).toContain('Properties.Add("name"');
  });

  it("reports every XML body that holds something unreadable", async () => {
    const { found } = await emit(`
      union U { string, int32 }
      model A { u: U; }
      interface Parts {
        @route("/a") @post a(@header contentType: "application/xml", @body body: A): void;
        @route("/b") @post b(@header contentType: "application/xml", @body body: A): void;
      }
    `);

    expect(found).toEqual(["unsupported-type", "unsupported-type"]);
  });

  it("refuses derived models that write a property differently", async () => {
    const { found } = await emit(`
      @discriminator("kind") model Pet { kind: string; }
      model Cat extends Pet { kind: "cat"; tags: int32[]; }
      model Dog extends Pet { kind: "dog"; tags: string[]; }
      interface Parts {
        @post send(@header contentType: "application/xml", @body body: Pet): void;
      }
    `);

    expect(found).toContain("unsupported-type");
  });

  it("writes no body conversion for JSON alone", async () => {
    const { outputs } = await emit("interface Parts { @post send(@body body: Widget): void; }");

    expect(Object.keys(outputs)).not.toContain("Demo.Generated/Requests/BodyFormats.cs");
  });

  it("reads a date and time header as an HTTP date unless encoded", async () => {
    const { outputs } = await emit(`
      scalar Stamp extends utcDateTime;
      interface Parts {
        read(
          @header a: utcDateTime,
          @header b: Stamp,
          @header @encode(DateTimeKnownEncoding.rfc3339) c: utcDateTime,
          @query d: utcDateTime,
        ): void;
      }
    `);

    const written = getFile(outputs, "PartsEndpoints.cs");
    expect(written.match(/Rfc7231DateTimeConverter>\([ab],/g)).toHaveLength(2);
    expect(written).toContain("UtcDateTimeConverter>(c,");
    expect(written).toContain("UtcDateTimeConverter>(d,");
  });

  it("names the handler's own parameters apart from the inputs", async () => {
    const { outputs } = await emit(
      "interface Parts { read(@query service: string, @cookie httpContext: string): void; }",
    );

    const written = getFile(outputs, "PartsEndpoints.cs");
    expect(written).toContain("IPartsService service2");
    expect(written).toContain("HttpContext httpContext2");
  });
});

describe("results", () => {
  const status = (code: number) => `{ @statusCode status: ${code}; @header h${code}: string }`;

  it("nests results beyond six types", async () => {
    // Statuses without a result type of their own each answer with a different one.
    const responses = [200, 201, 202, 204, 401, 404, 409, 422, 400, 418];
    const { outputs, found } = await emit(
      `interface Parts { read(): ${responses.map((code) => `{ @statusCode status: ${code} }`).join(" | ")}; }`,
    );

    expect(found).toEqual([]);
    const written = getFile(outputs, "PartsEndpoints.cs");
    expect(written.match(/HttpResults\.Results</g)!.length).toBeGreaterThan(1);
    expect(written).toContain("HttpResults.StatusCodeHttpResult");
  });

  it("shares one result type between cases that answer alike", async () => {
    const { outputs } = await emit(
      `interface Parts { read(): ${[418, 429].map(status).join(" | ")}; }`,
    );

    const written = getFile(outputs, "PartsEndpoints.cs");
    expect(written).not.toContain("HttpResults.Results<");
    expect(written.match(/ResponseHeaders\.With/g)).toHaveLength(2);
  });

  it("gives a Set-Cookie list a line per item, whatever its case and type", async () => {
    const { outputs, found } = await emit(
      'enum E { a, b } interface Parts { read(): { @header("set-cookie") cookies: E[]; @header("x-l") l: E[] }; }',
    );

    expect(found).toEqual([]);
    const written = getFile(outputs, "PartsEndpoints.cs");
    expect(written).toMatch(/"set-cookie", global::[\w.]+\.Parameters\.Items\(/);
    expect(written).toMatch(/"x-l", global::[\w.]+\.Parameters\.Join\(/);
  });

  it.each([
    'model Rec is Record<Rec>; @route("/b") @post op a(@body b?: Rec): void;',
    'model Rec is Record<Rec | null>; model Box { rec: Rec } @route("/b") @post op a(@body b: Box): void;',
    'model A is Record<B>; model B is Record<A>; @route("/b") @post op a(@body b: A): void;',
    'model A is Array<A | null>; @route("/b") @post op a(@body b: A): void;',
    'model A is Array<[A]>; model Box { a: A } @route("/b") @post op a(@body b: Box): void;',
  ])("reports a list or record that holds itself: %s", async (code) => {
    const { found } = await emit(code);

    expect(found).toContain("unsupported-type");
  });

  it.each([
    'model Node { children: Record<Node>; } @route("/b") @post op a(@body b: Record<Node>): void;',
    "model Node { children: Record<Node>; } op a(): Record<Node>;",
    'model Node { children: Record<Node>; } model Box { all: Record<Node>; } @route("/b") @post op a(@body b: Box): void;',
    "model Rec is Record<Node>; model Node { children: Rec; } op a(): Rec;",
    "model Node { children: Record<Node[]>; } op a(): Record<Node[]>;",
    "model Node { children: Node[]; } op a(): Node[];",
    'model Node { @visibility(Lifecycle.Read) id: string; children: Record<Node>; } @route("/b") @post op a(@body b: Record<Node>): void;',
    'model A is Record<{ kids: A; @visibility(Lifecycle.Read) id: string }>; @route("/b") @post op a(@body b: A): void;',
    'model A is Array<{ kids: A; @visibility(Lifecycle.Read) id: string }>; @route("/b") @post op a(@body b: A): void;',
  ])("accepts a list or record that leads back through a model: %s", async (code) => {
    const { found } = await emit(code);

    expect(found).toEqual([]);
  });

  it("writes a model sent as text/xml as XML", async () => {
    const { outputs, found } = await emit(
      'interface Parts { op read(): { @header contentType: "text/xml"; @body body: Widget | null }; }',
    );

    expect(found).not.toContain("unsupported-type");
    expect(Object.values(outputs).join("")).toContain("BodyFormats.WriteXml");
  });

  it.each([
    '@post op send(@header contentType: "text/plain", @body body: Widget): void;',
    '@post op send(@header contentType: "text/plain", @body ids: int32[]): void;',
    'op read(): { @header contentType: "application/xml"; @body body: Widget | { id: string } };',
    'op read(): { @header contentType: "application/xml"; @body body: { @encodedName("application/xml", "has space") name: string } };',
    "op read(): { @header made: Widget };",
  ])("writes nothing for %s", async (code) => {
    const { outputs, found } = await emit(`interface Parts { ${code} }`);

    expect(found).toContain("unsupported-type");
    expect(outputs).toEqual({});
  });
});

describe("cookies", () => {
  it("reads every one so that a bare comma is refused", async () => {
    const code = `
      enum Color { red, blue }
      interface Parts {
        read(
          @cookie color?: Color,
          @cookie shade: "light" | "dark",
          @cookie theme?: string,
          @cookie visits?: int32,
          @cookie names?: string[],
        ): void;
      }
    `;
    const { outputs, found } = await emit(code);

    expect(found).toEqual([]);
    const written = getFile(outputs, "PartsEndpoints.cs");
    const controllers = await emit(code, { style: "controllers" });
    const action = getFile(controllers.outputs, "PartsController.cs");
    for (const name of ["color", "shade", "theme", "visits", "names"]) {
      expect(written).toContain(`Parameters.Cookie(httpContext.Request, "${name}")`);
      expect(action).toContain(`Parameters.Cookie(this.HttpContext.Request, "${name}")`);
    }
    expect(written + action).not.toContain("Request.Cookies[");
  });
});

describe("validation", () => {
  it("declares checks on parameters and calls them on lists", async () => {
    const { outputs } = await emit(
      "interface Parts { read(@query @maxLength(2) a: string, @query @maxItems(1) b?: string[]): void; }",
    );

    const written = getFile(outputs, "PartsEndpoints.cs");
    expect(written).toContain("Validation.TextLength(0, 2)] string a");
    expect(written).toContain('"b", new global::Demo.Validation.ItemCountAttribute(0, 1))');
    expect(getFile(outputs, "DemoApiExtensions.cs")).toContain("services.AddValidation(");
    expect(written).toContain("Validation.SentItemCount(0, 1)] string? b");
    // Everything is bound, so ASP.NET Core can check it all.
    expect(Object.keys(outputs).some((path) => path.endsWith("RequestChecks.cs"))).toBe(false);
  });

  it("counts the items of a list parameter as they are sent", async () => {
    const { outputs } = await emit(`
      interface Parts {
        read(
          @header("x-days") @maxItems(1) days?: utcDateTime[],
          @query(#{ explode: true }) @minItems(2) ids?: int32[],
          @query(#{ explode: true }) @minItems(2) all: int32[],
        ): void;
      }
    `);

    const written = getFile(outputs, "PartsEndpoints.cs");
    expect(written).toContain("SentItemCount(0, 1, Dates = true)] string? days");
    expect(written).toContain("SentItemCount(2, 2147483647, OmittedWhenEmpty = true)] int[] ids");
    expect(written).toContain("SentItemCount(2, 2147483647)] int[] all");
  });

  const unbound = `
    interface Parts {
      @post send(
        @header contentType: "text/plain",
        @body @maxLength(3) note: string,
        @cookie @maxItems(1) colors?: string[],
      ): void;
    }
  `;

  it("has ASP.NET Core run the checks of what a handler reads itself", async () => {
    const { outputs } = await emit(unbound);

    const written = getFile(outputs, "PartsEndpoints.cs");
    expect(written).toContain("SendChecks checks,");
    expect(written).toContain("class SendChecks : global::Demo.Requests.RequestChecks<SendChecks>");
    expect(written).toContain('Parameters.Cookie(httpContext.Request, "colors")');
    expect(written).toContain("async () => global::Demo.Requests.Parameters.Check<string>(");
    expect(getFile(outputs, "Requests/RequestChecks.cs")).toContain("class RequestChecksResolver");
    expect(getFile(outputs, "DemoApiExtensions.cs")).toContain(
      "options.Resolvers.Insert(0, new global::Demo.Requests.RequestChecksResolver());",
    );
  });

  it("has a controller's filter run the checks of what an action reads itself", async () => {
    const { outputs } = await emit(unbound, { style: "controllers" });

    const written = getFile(outputs, "PartsController.cs");
    expect(written).toContain("[global::Demo.Requests.RunsChecksAttribute<SendChecks>]");
    expect(written).toContain('Parameters.Cookie(this.HttpContext.Request, "colors")');
    expect(getFile(outputs, "Requests/ActionBinding.cs")).toContain("runs.Create(http).Run(found,");
    expect(getFile(outputs, "DemoApiExtensions.cs")).not.toContain("RequestChecksResolver");
  });
});

describe("server paths", () => {
  async function routes(servers: string, route = '@route("/pet") op read(): void;') {
    const tester = Emitter;
    const [{ outputs }, diagnostics] = await tester.compileAndDiagnose(
      `${servers} @service namespace Demo; interface Pets { ${route} }`,
    );
    const found = diagnostics.map((d) => d.code.replace("sheridan-typespec-aspnet/", ""));
    return { found, file: getFile(outputs, "PetsEndpoints.cs") };
  }

  it.each([
    ['@server("/api/v3")', "/api/v3/pet"],
    ['@server("/api/v3/")', "/api/v3/pet"],
    ['@server("https://example.com/api")', "/api/pet"],
    ['@server("//example.com/api")', "/api/pet"],
    ['@server("example.com/api")', "/api/pet"],
    ['@server("{endpoint}/api", "", { endpoint: url })', "/api/pet"],
    ['@server("https://a.example/api") @server("http://localhost:5000/api")', "/api/pet"],
    ['@server("https://example.com")', "/pet"],
    ['@server("{endpoint}", "", { endpoint: url })', "/pet"],
    ['@server("https://example.com/?q=/x")', "/pet"],
  ])("starts the routes of %s at its path", async (servers, pattern) => {
    const { found, file } = await routes(servers);

    expect(found).toEqual([]);
    expect(file).toContain(`MapGroup(api, "${pattern}")`);
  });

  it.each([
    '@server("https://a.example/v1") @server("https://b.example/v2")',
    '@server("https://a.example/v1") @server("https://b.example")',
    '@server("https://example.com/{version}", "", { version: string })',
  ])("leaves the routes of %s at the root, with a warning", async (servers) => {
    const { found, file } = await routes(servers);

    expect(found).toEqual(["server-path-ignored"]);
    expect(file).toContain('MapGroup(api, "/pet")');
  });
});

describe("numbers that can be fractions", () => {
  it("checks how they are sent, as ASP.NET Core reads more than the spec writes", async () => {
    const { outputs } = await emit(`
      interface Parts {
        @route("/{v}") @get read(
          @path v: float64,
          @query d?: decimal,
          @query(#{ explode: true }) many?: float32[],
          @header("x-ratio") ratio?: float64,
          @query count?: int32,
        ): void;
      }
    `);

    const written = getFile(outputs, "PartsEndpoints.cs");
    expect(written).toContain('Parameters.Number<double>("route", "v")');
    expect(written).toContain('Parameters.Number<decimal>("query", "d")');
    expect(written).toContain('Parameters.Number<float>("query", "many", true)');
    expect(written).toContain('Parameters.Number<double>("header", "x-ratio")');
    expect(written).not.toContain('"query", "count"');
  });

  it("refuses NaN and infinity in a model and in a body that is none", async () => {
    const { outputs } = await emit(`
      model Base { a?: float64; }
      model Held extends Base { b: Record<float32[]>; }
      model Plain { c?: decimal; d?: int64; e?: Held; }
      interface Parts {
        @route("/a") @post a(@body body: Held): void;
        @route("/b") @post b(@body body: float64[]): void;
        @route("/c") @post c(@body body: Plain): void;
      }
    `);

    expect(getFile(outputs, "Held.cs")).toContain("Finite.Require(A);");
    expect(getFile(outputs, "Held.cs")).toContain("Finite.Require(B);");
    // A model checks its own values, so one that only holds another checks nothing.
    expect(getFile(outputs, "Plain.cs")).not.toContain("IJsonOnDeserialized");
    expect(getFile(outputs, "PartsEndpoints.cs").match(/Parameters\.Finite\(/g)).toHaveLength(1);
  });
});
