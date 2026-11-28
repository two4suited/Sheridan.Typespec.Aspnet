import { expectDiagnosticEmpty, expectDiagnostics } from "@typespec/compiler/testing";
import { describe, expect, it } from "vitest";
import { collectModel } from "../dist/src/model/collect.js";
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

/** The type of the first parameter of the only operation, used to probe type references. */
async function parameterType(typespec: string, declarations = "") {
  const model = await collect(`${declarations} op read(@query value: ${typespec}): void;`);
  return { model, type: operation(model, "read").parameters[0].type };
}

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
    expect(pages.map((p) => declaration(model, p.templateArguments[0]).name)).toEqual(["A", "B"]);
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

describe("model diagnostics", () => {
  it("reports a type that cannot be generated", async () => {
    const diagnostics = await EmitterTester.diagnose(
      "@service namespace Demo; model A { value: void; } op read(): A;",
    );

    expectDiagnostics(diagnostics, { code: "typespec-aspnet/unsupported-type" });
  });

  it("does not repeat the HTTP library's own diagnostics", async () => {
    const diagnostics = await HttpTester.emit("typespec-aspnet").diagnose(
      "@service namespace Demo; @get op a(): void; @get op b(): void;",
    );

    // One for each of the two clashing operations, and no second copy of either.
    const duplicate = { code: "@typespec/http/duplicate-operation" };
    expectDiagnostics(diagnostics, [duplicate, duplicate]);
  });

  it("reports nothing for an ordinary spec", async () => {
    const diagnostics = await HttpTester.emit("typespec-aspnet").diagnose(
      "@service namespace Demo; model A { b: string; } op read(): A;",
    );

    expectDiagnosticEmpty(diagnostics);
  });
});
