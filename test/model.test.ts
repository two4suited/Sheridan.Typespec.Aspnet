import { expectDiagnosticEmpty, expectDiagnostics } from "@typespec/compiler/testing";
import { describe, expect, it } from "vitest";
import { collectModel } from "../dist/src/model/collect.js";
import { policiesOf } from "../dist/src/render/shared/policies.js";
import { planRoutes } from "../dist/src/render/shared/routes.js";
import type {
  ApiModel,
  ModelDeclaration,
  OperationModel,
  TypeDeclaration,
  TypeRef,
} from "../dist/src/model/types.js";
import { EmitterTester, HttpTester } from "./tester.js";

async function collect(code: string): Promise<ApiModel> {
  const { program } = await HttpTester.compile(`@service namespace Demo; ${code}`);
  return collectModel(program);
}

function operation(model: ApiModel, name: string): OperationModel {
  const found = model.services
    .flatMap((service) => service.groups)
    .flatMap((group) => group.operations)
    .find((candidate) => candidate.name === name);
  expect(found, `operation ${name}`).toBeDefined();
  return found!;
}

function declaration(model: ApiModel, type: TypeRef): TypeDeclaration {
  expect(type.kind).toBe("named");
  return model.types.get((type as { id: string }).id)!;
}

function named(model: ApiModel, name: string): ModelDeclaration {
  const found = [...model.types.values()].find((type) => type.name === name);
  expect(found, `type ${name}`).toBeDefined();
  return found as ModelDeclaration;
}

/** Collects a spec that is expected to raise warnings. */
async function collectWithWarnings(code: string): Promise<ApiModel> {
  const [{ program }, diagnostics] = await HttpTester.compileAndDiagnose(
    `@service namespace Demo; ${code}`,
  );
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return collectModel(program);
}

/** The type of the first parameter of the only operation, used to probe type references. */
async function parameterType(typespec: string, declarations = "") {
  const model = await collect(`${declarations} op read(@query value: ${typespec}): void;`);
  return { model, type: operation(model, "read").parameters[0].type };
}

describe("defaults too large to hold exactly", () => {
  it("are kept as their text, alone or in a list", async () => {
    const model = await collect(`
      @route("/a") @get op read(
        @query size?: int64 = 9007199254740993,
        @query sizes?: int64[] = #[9007199254740993, 2],
        @query small?: int32 = 5,
      ): void;
    `);

    const [size, sizes, small] = operation(model, "read").parameters;
    expect([size.default, size.largeDefault]).toEqual(["9007199254740993", true]);
    expect(sizes.default).toEqual(["9007199254740993", 2]);
    expect([small.default, small.largeDefault]).toEqual([5, undefined]);
  });
});

describe("bodies that visibility empties", () => {
  it("are optional, and a body with something left is not", async () => {
    const model = await collect(`
      model Written { @visibility(Lifecycle.Create) name: string; }
      model Read { @visibility(Lifecycle.Create) name: string; id: string; }
      @route("/a") @get op none(@bodyRoot input: Written): void;
      @route("/b") @get op some(@bodyRoot input: Read): void;
      @route("/c") @post op sent(@bodyRoot input: Written): void;
      model Derived extends Written { @visibility(Lifecycle.Create) size: int32; }
      @route("/d") @get op derived(@bodyRoot input: Derived): void;
      @route("/e") @get op typed(
        @header contentType: "application/json", @bodyRoot input: Written): void;
    `);

    expect(operation(model, "derived").body!.optional).toBe(true);
    const [contentType] = operation(model, "typed").parameters;
    expect(contentType.optional).toBe(true);

    expect(operation(model, "none").body!.optional).toBe(true);
    expect(operation(model, "some").body!.optional).toBe(false);
    expect(operation(model, "sent").body!.optional).toBe(false);
  });
});

describe("bodies that are discriminated unions", () => {
  const unions = `
    model Dog { bark: string; }
    @discriminated union Wrapped { dog: Dog, text: string }
    @discriminated union Words { name: string, link: url }
  `;
  const sentAs = async (code: string) => {
    const { body, responses } = operation(await collect(`${unions} ${code}`), "send");
    return [body, responses[0].contents[0].body].map((found) => found?.contentTypes.join());
  };

  it.each([
    ["with a string case", "op send(@body body: Wrapped): Wrapped;"],
    ["with only string cases", "op send(@body body: Words): Words;"],
    ["that may be null", "op send(@body body: Wrapped | null): Wrapped | null;"],
  ])("are JSON in an envelope %s", async (_, code) => {
    expect(await sentAs(code)).toEqual(["application/json", "application/json"]);
  });

  it("keep a content type the spec names", async () => {
    const code = `op send(@header contentType: "application/vnd.pet+json", @body body: Wrapped): {
      @header contentType: "application/vnd.pet+json"; @body found: Wrapped;
    };`;

    expect(await sentAs(code)).toEqual(["application/vnd.pet+json", "application/vnd.pet+json"]);
  });
});

describe("void bodies", () => {
  it("collects a void body as no body, without diagnostics", async () => {
    const [{ program }, diagnostics] = await HttpTester.compileAndDiagnose(`
      @service namespace Demo;
      @post op send(@header contentType: "application/json", @body body: void): {
        @statusCode _: 404;
        @header reason: string;
        @body body: void;
      };
    `);
    const model = collectModel(program);
    expect(diagnostics).toEqual([]);
    expect(program.diagnostics).toEqual([]);
    const send = operation(model, "send");
    expect(send.body).toBeUndefined();
    expect(send.parameters).toEqual([]);
    expect(send.responses[0].contents).toEqual([
      { headers: [expect.objectContaining({ wireName: "reason" })], body: undefined },
    ]);
  });

  it("collects the default response tsp-openapi3 writes, and a void body root", async () => {
    const model = await collect(`
      @error model Failure<Body = void> { @body body: Body; }
      op read(@bodyRoot request: void): Failure;
    `);
    const read = operation(model, "read");
    expect(read.body).toBeUndefined();
    expect(read.responses).toMatchObject([
      { status: "default", isError: true, contents: [{ body: undefined }] },
    ]);
  });
});

describe("services and groups", () => {
  it("describes the service, its servers and its groups", async () => {
    const { program } = await HttpTester.compile(`
      /** Widgets for sale. */
      @service
      @server("https://example.com", "Production")
      namespace Acme.Shop;

      @route("/widgets") interface Widgets { @get list(): void; }
      @route("/health") @get op health(): void;
    `);
    const [service] = collectModel(program).services;

    expect(service).toMatchObject({
      namespace: ["Acme", "Shop"],
      doc: "Widgets for sale.",
      servers: [{ url: "https://example.com", description: "Production" }],
    });
    expect(service.groups.map((group) => [group.name, group.kind])).toEqual(
      expect.arrayContaining([
        ["Widgets", "interface"],
        ["Shop", "namespace"],
      ]),
    );
  });
});

describe("operations", () => {
  const spec = `
    model Widget { id: string; name: string; }

    @route("/widgets")
    interface Widgets {
      /** Reads one. */
      @get read(
        @path id: string,
        @query(#{ explode: true }) tags?: string[],
        @header("x-trace") trace?: string,
        @cookie session?: string,
      ): Widget | NotFoundResponse;

      @post create(@body widget: Widget): {
        @statusCode _: 201;
        @header location: url;
        @body widget: Widget;
      };
    }
  `;

  it("describes verbs, routes and parameters", async () => {
    const model = await collect(spec);
    const read = operation(model, "read");

    expect(read).toMatchObject({ verb: "get", path: "/widgets/{id}", doc: "Reads one." });
    expect(read.parameters.map((p) => [p.name, p.in, p.wireName, p.optional, p.explode])).toEqual([
      ["id", "path", "id", false, false],
      ["tags", "query", "tags", true, true],
      ["trace", "header", "x-trace", true, false],
      ["session", "cookie", "session", true, false],
    ]);
    expect(read.body).toBeUndefined();
  });

  it("describes every response with its status, headers and body", async () => {
    const model = await collect(spec);

    expect(operation(model, "read").responses.map((r) => r.status)).toEqual([200, 404]);

    const [created] = operation(model, "create").responses;
    expect(created.status).toBe(201);
    expect(created.contents[0].headers).toMatchObject([{ name: "location", wireName: "location" }]);
    expect(created.contents[0].body).toMatchObject({ kind: "single" });
  });

  it("marks error responses, ranges and default responses", async () => {
    const model = await collect(`
      @error model Failure { @statusCode @minValue(500) @maxValue(599) code: int32; }
      @error model Other { message: string; }
      op read(): void | Failure | Other;
    `);
    const responses = operation(model, "read").responses;

    expect(responses.map((r) => [r.status, r.isError])).toEqual(
      expect.arrayContaining([
        [204, false],
        [{ start: 500, end: 599 }, true],
        ["default", true],
      ]),
    );
  });

  it("keeps header and path properties out of an implicit body", async () => {
    const model = await collect(`
      @post @route("/{id}")
      op update(@path id: string, @header etag: string, name: string): void;
    `);
    const body = operation(model, "update").body!;

    expect(body.kind).toBe("single");
    const type = declaration(model, (body as { type: TypeRef }).type) as ModelDeclaration;
    expect(type.properties.map((property) => property.name)).toEqual(["name"]);
  });

  it("describes file and multipart bodies", async () => {
    const model = await collect(`
      @route("/f") @post op upload(@bodyRoot file: File): void;
      @route("/m") @post op send(
        @header contentType: "multipart/form-data",
        @multipartBody body: { title: HttpPart<string>; files: HttpPart<File>[]; },
      ): void;
    `);

    expect(operation(model, "upload").body).toMatchObject({ kind: "file" });
    expect(operation(model, "send").body).toMatchObject({
      kind: "multipart",
      parts: [
        { name: "title", multi: false, body: { kind: "single" } },
        { name: "files", multi: true, body: { kind: "file" } },
      ],
    });
  });

  it("describes authentication, its schemes and anonymous operations", async () => {
    const { program } = await HttpTester.compile(`
      @service @useAuth(BearerAuth) namespace Demo;

      alias Auth<Scopes extends string[]> = OAuth2Auth<
        [{ type: OAuth2FlowType.clientCredentials; tokenUrl: "https://example.com/token" }],
        Scopes
      >;

      @route("/a") op inherited(): void;
      @route("/b") @useAuth(NoAuth) op open(): void;
      @route("/c") @useAuth(Auth<["read"]> | ApiKeyAuth<ApiKeyLocation.header, "x-key">)
      op either(): void;
    `);
    const model = collectModel(program);
    const [service] = model.services;
    const types = Object.fromEntries(service.authSchemes.map((s) => [s.id, s.type]));
    const required = (name: string) =>
      operation(model, name).auth.map((option) =>
        option.requirements.map((r) => [types[r.scheme], r.scopes]),
      );

    expect(required("inherited")).toEqual([[["http", []]]]);
    expect(required("open")).toEqual([[["noAuth", []]]]);
    expect(required("either")).toEqual([[["oauth2", ["read"]]], [["apiKey", []]]]);
    expect(service.authSchemes.find((s) => s.type === "apiKey")).toMatchObject({
      in: "header",
      name: "x-key",
    });
  });
});

describe("types", () => {
  it("describes built-ins, arrays, records, nullables and literals", async () => {
    const cases: [string, unknown][] = [
      ["int32", { kind: "scalar", name: "int32" }],
      ["string[]", { kind: "array", element: { kind: "scalar", name: "string" } }],
      [
        "Record<unknown>[]",
        { kind: "array", element: { kind: "record", value: { kind: "unknown" } } },
      ],
      ["string | null", { kind: "nullable", type: { kind: "scalar", name: "string" } }],
      ['"on"', { kind: "literal", value: "on" }],
    ];
    for (const [typespec, expected] of cases) {
      expect((await parameterType(typespec)).type, typespec).toEqual(expected);
    }
  });

  it("declares enums, named unions and custom scalars", async () => {
    const color = await parameterType("Color", 'enum Color { Red, Green: "g" }');
    expect(declaration(color.model, color.type)).toMatchObject({
      kind: "enum",
      name: "Color",
      members: [
        { name: "Red", value: "Red" },
        { name: "Green", value: "g" },
      ],
    });

    const size = await parameterType("Size", 'union Size { small: "s", other: string }');
    expect(declaration(size.model, size.type)).toMatchObject({
      kind: "union",
      variants: [{ name: "small" }, { name: "other" }],
    });

    const id = await parameterType("Id", "scalar Id extends string; ");
    expect(declaration(id.model, id.type)).toMatchObject({ kind: "scalar", builtin: "string" });
  });

  it("keeps a nullable named union as a union", async () => {
    const { model, type } = await parameterType("Size", "union Size { int32, null, string }");

    expect(type.kind).toBe("nullable");
    const union = declaration(model, (type as { type: TypeRef }).type);
    expect(union).toMatchObject({ kind: "union", name: "Size" });
    expect((union as { variants: unknown[] }).variants).toHaveLength(2);
  });

  it("describes properties with wire names, defaults, visibility and docs", async () => {
    const model = await collect(`
      model Widget {
        /** Identifier. */
        @visibility(Lifecycle.Read) id: string;
        @encodedName("application/json", "display_name") name?: string = "dial";
        removed: never;
      }
      op read(): Widget;
    `);
    const [id, name, ...rest] = named(model, "Widget").properties;

    expect(rest).toEqual([]);
    expect(id).toMatchObject({ doc: "Identifier.", visibility: ["Read"], optional: false });
    expect(name).toMatchObject({ wireName: "display_name", default: "dial", optional: true });
    expect(name.visibility).toContain("Create");
  });

  it("handles extends, is, spread and additional properties", async () => {
    const model = await collect(`
      model Base { id: string; }
      model Derived extends Base { extra: int32; }
      model Copy is Base { more: int32; }
      model Spread { ...Base; other: int32; }
      model Open { fixed: string; ...Record<int32>; }
      model Bag extends Record<string> { fixed: string; }
      op read(): [Derived, Copy, Spread, Open, Bag];
    `);
    const names = (name: string) => named(model, name).properties.map((p) => p.name);

    expect(named(model, "Derived").base).toBe(named(model, "Base").id);
    expect(names("Derived")).toEqual(["extra"]);
    expect(names("Copy")).toEqual(["id", "more"]);
    expect(named(model, "Copy").base).toBeUndefined();
    expect(names("Spread")).toEqual(["id", "other"]);
    expect(named(model, "Open").additionalProperties).toEqual({ kind: "scalar", name: "int32" });
    expect(named(model, "Bag")).not.toHaveProperty("base");
    expect(named(model, "Bag").additionalProperties).toEqual({ kind: "scalar", name: "string" });
  });

  it("keeps template instances apart, with their arguments", async () => {
    const model = await collect(`
      model Page<T> { items: T[]; }
      model A { a: string; }
      model B { b: string; }
      @route("/a") op a(): Page<A>;
      @route("/b") op b(): Page<B>;
      @route("/c") op c(): Page<A>;
    `);
    const pages = [...model.types.values()].filter((type) => type.name === "Page");

    expect(pages).toHaveLength(2);
    expect(pages.map((p) => declaration(model, p.templateArguments[0] as TypeRef).name)).toEqual([
      "A",
      "B",
    ]);
  });

  it("handles recursive types and derived models named only through their base", async () => {
    const model = await collect(`
      model Node { children: Node[]; }
      @discriminator("kind") model Pet { kind: string; }
      model Cat extends Pet { kind: "cat"; }
      op read(): { tree: Node; pet: Pet; };
    `);

    const node = named(model, "Node");
    expect(node.properties[0].type).toEqual({
      kind: "array",
      element: { kind: "named", id: node.id },
    });
    expect(named(model, "Pet").discriminator).toBe("kind");
    expect(named(model, "Cat").base).toBe(named(model, "Pet").id);
  });

  it("records where inline types are used", async () => {
    const model = await collect("op read(): { nested: { value: string; }; };");
    const inline = [...model.types.values()].filter((type) => type.name === undefined);

    expect(inline.map((type) => type.usage)).toEqual([
      ["Demo", "read", "response"],
      ["Demo", "read", "response", "nested"],
    ]);
  });

  it("collects the same model every time", async () => {
    const spec = "model A { b: B; } model B { a?: A; } op read(): A;";
    const describeModel = async () =>
      JSON.stringify([...(await collect(spec)).types], (key, value) =>
        key === "source" ? undefined : value,
      );

    expect(await describeModel()).toBe(await describeModel());
  });
});

describe("bodies with metadata", () => {
  const widget = `
    model Widget {
      @path id: string;
      @header etag?: string;
      name: string;
    }
  `;
  const bodyType = (model: ApiModel, name: string) =>
    declaration(model, (operation(model, name).body as { type: TypeRef }).type) as ModelDeclaration;
  const propertyNames = (type: ModelDeclaration) => type.properties.map((p) => p.name);

  it("keeps the model's name and lists what the body leaves out", async () => {
    const model = await collect(
      `${widget} @get @route("/{id}") op read(@path id: string): Widget;`,
    );
    const [response] = operation(model, "read").responses;
    const body = response.contents[0].body as { type: TypeRef };
    const type = declaration(model, body.type) as ModelDeclaration;

    expect(type.name).toBe("Widget");
    // `@path` only moves a property out of a request, so a response still carries `id`.
    expect(propertyNames(type)).toEqual(["id", "name"]);
    expect(type.omitted).toEqual(["etag"]);
    expect(response.contents[0].headers.map((h) => h.name)).toEqual(["etag"]);
  });

  it("sends an explicit body as written", async () => {
    const model = await collectWithWarnings(`
      @post @route("/{id}")
      op send(@path id: string, @body data: { @header h2: string; y: string }): void;
    `);

    expect(propertyNames(bodyType(model, "send"))).toEqual(["h2", "y"]);
    expect(operation(model, "send").parameters.map((p) => p.name)).toEqual(["id"]);
  });

  it("removes nested metadata from implicit and root bodies", async () => {
    const model = await collect(`
      @post @route("/a") op nested(inner: { @header h: string; y: string }): void;
      @post @route("/b") op root(@bodyRoot data: { @header h3: string; y: string }): void;
    `);

    const outer = bodyType(model, "nested");
    const inner = declaration(model, outer.properties[0].type) as ModelDeclaration;
    expect(propertyNames(inner)).toEqual(["y"]);
    expect(propertyNames(bodyType(model, "root"))).toEqual(["y"]);
    expect(operation(model, "root").parameters.map((p) => p.name)).toEqual(["h3"]);
  });

  it("marks a response error when only its body is an error model", async () => {
    const model = await collect(`
      @error model Failure { message: string; }
      op read(): { @statusCode _: 404; @body body: Failure };
    `);

    expect(operation(model, "read").responses[0].isError).toBe(true);
  });
});

describe("details later features need", () => {
  it("keeps additional properties inherited from a named record", async () => {
    const model = await collect(`
      model Bag is Record<int32>;
      model Derived extends Bag { x: int32; }
      op read(): Derived;
    `);

    expect(named(model, "Derived").additionalProperties).toEqual({
      kind: "scalar",
      name: "int32",
    });
  });

  it("tells template instances with value arguments apart", async () => {
    const model = await collect(`
      model Limited<Max extends valueof int32> { value: string; }
      op read(): { a: Limited<1>; b: Limited<2> };
    `);
    const instances = [...model.types.values()].filter((type) => type.name === "Limited");

    expect(instances.map((type) => type.templateArguments)).toEqual([
      [{ kind: "literal", value: 1 }],
      [{ kind: "literal", value: 2 }],
    ]);
  });

  it("uses friendly names", async () => {
    const model = await collect(`
      @friendlyName("{name}Page", T) model Page<T> { items: T[]; }
      model Widget { id: string; }
      op read(): Page<Widget>;
    `);

    expect(named(model, "WidgetPage")).toBeDefined();
  });

  it("keeps custom scalar chains and enum members", async () => {
    const model = await collect(`
      scalar Id extends string;
      scalar ShortId extends Id;
      enum Color { Red, Green }
      op read(): { id: ShortId; color: Color.Red };
    `);
    const short = named(model, "ShortId") as unknown as { base: TypeRef; builtin: string };

    expect(short.builtin).toBe("string");
    expect(declaration(model, short.base).name).toBe("Id");
    const color = named(model, "Color");
    const response = [...model.types.values()].find((t) => t.name === undefined);
    expect((response as ModelDeclaration).properties[1].type).toEqual({
      kind: "enumMember",
      enum: color.id,
      member: "Red",
    });
  });

  it("keeps a discriminated union's discriminator", async () => {
    const model = await collect(`
      @discriminated(#{ envelope: "none", discriminatorPropertyName: "type" })
      union Shape { circle: { type: "circle" }, square: { type: "square" } }
      op read(): { shape: Shape };
    `);

    expect(named(model, "Shape")).toMatchObject({
      discriminator: { property: "type", envelope: "none" },
    });
  });

  it("keeps multipart part headers, shared routes and patch optionality", async () => {
    const model = await collectWithWarnings(`
      @route("/m") @post op send(
        @header contentType: "multipart/form-data",
        @multipartBody body: { a: HttpPart<{ @header("x-part") ph: string; v: string }> },
      ): void;
      @sharedRoute @route("/s") op one(@query a: string): void;
      @sharedRoute @route("/s") op two(@query b: string): void;
      model Widget { name: string; }
      @route("/p") @patch(#{ implicitOptionality: true }) op change(@body w: Widget): void;
    `);

    expect(operation(model, "send").body).toMatchObject({
      parts: [{ headers: [{ name: "ph", wireName: "x-part" }] }],
    });
    expect(operation(model, "one").sharedRoute).toBe(true);
    expect(operation(model, "change").implicitOptionality).toBe(true);
  });

  it("drops never variants and keeps large numbers exact", async () => {
    const model = await collect(
      "op read(@query a: string | never, @query b: 9007199254740993): void;",
    );
    const [a, b] = operation(model, "read").parameters;

    expect((declaration(model, a.type) as { variants: unknown[] }).variants).toHaveLength(1);
    expect(b.type).toMatchObject({ kind: "literal", text: "9007199254740993" });
  });
});

const versionedSpec = (body: string, namespace = "") => `
  using TypeSpec.Versioning;
  @service @versioned(Versions) ${namespace} namespace Demo;
  enum Versions { v1, v2: "2024-01-01" }
  ${body}
`;

async function collectVersions(body: string, namespace = ""): Promise<ApiModel> {
  const { program } = await HttpTester.import("@typespec/versioning").compile(
    versionedSpec(body, namespace),
  );
  return collectModel(program);
}

/** The operations of one version, by name. */
const operationsOf = (model: ApiModel, version: number) =>
  new Map(
    model.services[version].groups
      .flatMap((group) => group.operations)
      .map((found) => [found.name, found]),
  );

describe("versioning", () => {
  it("reads each version as a service with its own operations and types", async () => {
    const model = await collectVersions(`
      model A {
        @renamedFrom(Versions.v2, "old") named: string;
        @added(Versions.v2) extra?: string;
      }
      op read(): A;
      @added(Versions.v2) @route("/more") op more(): A;
    `);

    expect(model.services.map((service) => service.version)).toEqual([
      { name: "v1", part: "V1", service: ["Demo"] },
      { name: "v2", part: "V2", service: ["Demo"] },
    ]);
    expect([...operationsOf(model, 0).keys()]).toEqual(["read"]);
    expect([...operationsOf(model, 1).keys()]).toEqual(["read", "more"]);
    const shapes = [...model.types.values()]
      .filter((type) => type.name === "A")
      .map((type) => [
        type.version?.name,
        (type as ModelDeclaration).properties.map((p) => p.name),
      ]);
    expect(shapes).toEqual([
      ["v1", ["old"]],
      ["v2", ["named", "extra"]],
    ]);
  });

  it("starts the route with the version when the spec does not say how it is sent", async () => {
    const model = await collectVersions("op read(): string;");

    expect(operationsOf(model, 1).get("read")!.version).toEqual({
      value: "2024-01-01",
      required: [],
      server: false,
      prefix: true,
    });
  });

  it("takes a version declared in the query or a header from there", async () => {
    const model = await collectVersions(`
      @route("/a") op query(@query("api-version") version: Versions): string;
      @route("/b") op header(@header("x-version") version: Versions): string;
    `);

    const found = operationsOf(model, 0);
    expect(found.get("query")!.version).toMatchObject({
      required: [{ in: "query", name: "api-version" }],
      prefix: false,
    });
    expect(found.get("header")!.version).toMatchObject({
      required: [{ in: "header", name: "x-version" }],
      prefix: false,
    });
    expect(found.get("query")!.parameters[0].type).toMatchObject({
      kind: "enumMember",
      member: "v1",
    });
  });

  it("writes a version in the path into the route, which takes no input for it", async () => {
    const model = await collectVersions(
      '@route("/{version}/items") op read(@path version: Versions): string;',
    );

    expect(operationsOf(model, 1).get("read")).toMatchObject({
      uriTemplate: "/2024-01-01/items",
      parameters: [],
      version: { prefix: false },
    });
  });

  it("writes a version in the server path into the server URL", async () => {
    const model = await collectVersions(
      "op read(): string;",
      '@server("{endpoint}/{version}", "Demo", { endpoint: url, version: Versions })',
    );

    expect(model.services.map((service) => service.servers[0].url)).toEqual([
      "{endpoint}/v1",
      "{endpoint}/2024-01-01",
    ]);
    expect(operationsOf(model, 0).get("read")!.version!.prefix).toBe(false);
  });

  it("says who may call the operations of each version", async () => {
    const model = await collectVersions(
      `
        op read(): string;
        @route("/open") @useAuth(NoAuth) @added(Versions.v2) op open(): string;
      `,
      "@useAuth(BearerAuth)",
    );

    expect(policiesOf(model).map((policy) => policy.name)).toEqual([
      "Spec.v1.Demo.read",
      "Spec.v2.Demo.read",
    ]);
    expect(operationsOf(model, 1).get("open")!.anonymous).toBe(true);
  });

  it("starts routes with the version when the server path holding it is ignored", async () => {
    const [{ program }] = await HttpTester.import("@typespec/versioning").compileAndDiagnose(
      versionedSpec(
        "op read(): string;",
        '@server("{endpoint}/{version}/{tenant}", "Demo", { endpoint: url, version: Versions, tenant: string })',
      ),
    );
    const routes = planRoutes(program, collectModel(program)).routes;

    expect([...routes.values()].map((route) => route.segments.map((part) => part.text))).toEqual([
      ["v1"],
      ["2024-01-01"],
    ]);
  });

  it("refuses a version sent in a cookie", async () => {
    const diagnostics = await EmitterTester.import(
      "@typespec/http",
      "@typespec/versioning",
    ).diagnose(versionedSpec("using Http; op read(@cookie version: Versions): string;"));

    expect(diagnostics.map((found) => found.code)).toContain(
      "sheridan-typespec-aspnet/version-cookie",
    );
  });

  it("refuses a version that may be left out", async () => {
    const diagnostics = await EmitterTester.import(
      "@typespec/http",
      "@typespec/versioning",
    ).diagnose(versionedSpec("using Http; op read(@query version?: Versions): string;"));

    expect(diagnostics.map((found) => found.code)).toContain(
      "sheridan-typespec-aspnet/optional-version-parameter",
    );
  });
});

describe("model diagnostics", () => {
  it("reports a type that cannot be generated", async () => {
    const diagnostics = await EmitterTester.diagnose(
      "@service namespace Demo; model A { value: void; } op read(): A;",
    );

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/unsupported-type" });
  });

  it("does not repeat the HTTP library's own diagnostics", async () => {
    const diagnostics = await HttpTester.emit("sheridan-typespec-aspnet").diagnose(
      "@service namespace Demo; @get op a(): void; @get op b(): void;",
    );

    // One for each of the two clashing operations, and no second copy of either.
    const duplicate = { code: "@typespec/http/duplicate-operation" };
    expectDiagnostics(diagnostics, [duplicate, duplicate]);
  });

  it("reports nothing for an ordinary spec", async () => {
    const diagnostics = await HttpTester.emit("sheridan-typespec-aspnet").diagnose(
      "@service namespace Demo; model A { b: string; } op read(): A;",
    );

    expectDiagnosticEmpty(diagnostics);
  });
});

describe("visibility", () => {
  it("builds a shape for each request phase that differs", async () => {
    const model = await collect(`
      model Widget {
        @visibility(Lifecycle.Read) id: string;
        @visibility(Lifecycle.Create) secret?: string;
        name: string;
      }
      @route("/w") interface Widgets {
        @get read(): Widget;
        @post create(@body w: Widget): Widget;
        @put replace(@body w: Widget): Widget;
      }
    `);
    const shapes = [...model.types.values()].map((type) => [
      type.kind === "model" ? type.phase : undefined,
      (type as ModelDeclaration).properties.map((property) => property.name),
    ]);

    expect(shapes).toEqual(
      expect.arrayContaining([
        [undefined, ["id", "name"]],
        ["Create", ["secret", "name"]],
        ["CreateOrUpdate", ["secret", "name"]],
      ]),
    );
  });

  it.each([
    '@discriminator("type") model Pet { type: string; } model Toy { id: string; } model Cat extends Pet { type: "cat"; toy: Toy; } model W { pet?: Pet; } @patch op change(@body w: MergePatchUpdate<W>): void;',
  ])("refuses a body shape it cannot protect: %s", async (code) => {
    const { program } = await HttpTester.compile(`@service namespace Demo; ${code}`);
    collectModel(program);

    expect(program.diagnostics.map((d) => d.code)).toContain(
      "sheridan-typespec-aspnet/unsupported-type",
    );
  });

  it("patches the models deriving from a discriminated model", async () => {
    const model = await collect(
      '@discriminator("type") model Pet { type: string; name: string; } model Cat extends Pet { type: "cat"; lives?: int32; } model Lion extends Cat { mane?: boolean; } model W { pet?: Pet; } @patch op change(@body w: MergePatchUpdate<W>): void;',
    );
    const patched = [...model.types.values()].filter(
      (type) => type.kind === "model" && type.patch,
    ) as { name: string; base?: string; properties: { name: string; optional: boolean }[] }[];
    const byName = new Map(patched.map((type) => [type.name, type]));

    expect([...byName.keys()].sort()).toEqual(
      expect.arrayContaining([
        "CatMergePatchUpdateOrCreate",
        "LionMergePatchUpdateOrCreate",
        "PetMergePatchUpdateOrCreate",
      ]),
    );
    // Each is the base of the next, and holds its own properties as optional.
    expect(model.types.get(byName.get("CatMergePatchUpdateOrCreate")!.base!)).toBe(
      byName.get("PetMergePatchUpdateOrCreate"),
    );
    expect(model.types.get(byName.get("LionMergePatchUpdateOrCreate")!.base!)).toBe(
      byName.get("CatMergePatchUpdateOrCreate"),
    );
    expect(
      byName.get("CatMergePatchUpdateOrCreate")!.properties.find((p) => p.name === "lives")!
        .optional,
    ).toBe(true);
  });

  it("leaves what is not visible on update out of the patch of a derived model", async () => {
    const model = await collect(
      '@discriminator("type") model Pet { type: string; } model Cat extends Pet { type: "cat"; @visibility(Lifecycle.Read) id: string; @visibility(Lifecycle.Create) secret: string; size: "s" | "l"; lives?: int32; } model W { pet?: Pet; } @patch op change(@body w: MergePatchUpdate<W>): void;',
    );
    const cat = [...model.types.values()].find(
      (type) => type.kind === "model" && type.patch && type.name?.startsWith("CatMergePatch"),
    ) as { properties: { name: string }[] };

    expect(cat.properties.map((p) => p.name).sort()).toEqual(["lives", "size", "type"]);
  });

  it.each([
    "model Inner { @visibility(Lifecycle.Read) id: string; } model W { c: Inner | string; } @post op make(@body w: W): void;",
    '@discriminator("type") model Pet { type: string; @visibility(Lifecycle.Read) id: string; } model Cat extends Pet { type: "cat"; } @post op make(@body p: Pet): void;',
  ])("copies unions and hierarchies for a request: %s", async (code) => {
    const model = await collect(code);
    const shapes = [...model.types.values()].filter(
      (type) => (type.kind === "model" || type.kind === "union") && type.phase === "Create",
    );

    expect(shapes.length).toBeGreaterThan(0);
  });

  it("marks merge-patch models", async () => {
    const model = await collect(`
      model Widget { name: string; part?: { code: string }; }
      @patch op change(@body w: MergePatchUpdate<Widget>): void;
    `);
    const patched = [...model.types.values()].filter((type) => type.kind === "model" && type.patch);

    expect(patched.length).toBe(2);
  });
});
