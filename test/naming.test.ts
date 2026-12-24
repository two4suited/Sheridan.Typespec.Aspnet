import { describe, expect, it } from "vitest";
import { collectModel } from "../dist/src/model/collect.js";
import { parameterName, pascalCase } from "../dist/src/naming/identifiers.js";
import { assignNames } from "../dist/src/naming/names.js";
import { EmitterTester, HttpTester, StreamTester } from "./tester.js";
import { getFile } from "./utils.js";

async function name(code: string) {
  const { program } = await HttpTester.compile(`@service namespace Demo; ${code}`);
  const names = assignNames(program, collectModel(program), "Demo");
  return {
    names,
    types: [...names.types.values()].map((type) => `${type.namespace}.${type.name}`),
    codes: program.diagnostics.map((d) => d.code),
  };
}

describe("identifiers", () => {
  it.each([
    ["widget_list", "WidgetList"],
    ["x-trace-id", "XTraceId"],
    ["URL", "URL"],
    ["2fa", "_2fa"],
    ["", "_"],
  ])("pascalCase(%j) is %s", (input, expected) => {
    expect(pascalCase(input)).toBe(expected);
  });

  it("escapes parameter names that are keywords", () => {
    expect(["Id", "class", "await", "Await"].map(parameterName)).toEqual([
      "id",
      "@class",
      "@await",
      "@await",
    ]);
  });
});

describe("type names", () => {
  it.each([
    ["a list", "model A is Array<T<A>>;", "TTArray"],
    ["a dictionary", "model A is Record<T<A>>;", "TTRecord"],
    ["a list of lists", "model A is Array<T<A[]>>;", "TTArrayArray"],
  ])("names a template instance whose argument is %s holding it (#424)", async (_, a, wanted) => {
    const { types } = await name(`model T<X> { v: X; } ${a} op a(): A;`);
    expect(types).toContain(`Demo.${wanted}`);
  });

  it("still names a template nested in itself in full", async () => {
    const { types } = await name("model T<X> { v: X; } model W { n: string; } op a(): T<T<W>>;");
    expect(types).toContain("Demo.TTW");
  });

  it("names a request record after a model that holds itself (#424)", async () => {
    const { types } = await name(`
      model T<X> { @visibility(Lifecycle.Read) id: string; v: X; }
      model A is Array<T<A>>;
      @post op a(@body b: T<A>): T<A>;
    `);
    expect(types).toEqual(expect.arrayContaining(["Demo.TTArray", "Demo.TTArrayCreate"]));
  });

  it("names template instances by concatenation, and honours friendly names", async () => {
    const { types, codes } = await name(`
      model Page<T> { items: T[]; }
      @friendlyName("{name}List", T) model Many<T> { items: T[]; }
      model Widget { id: string; }
      op read(): { a: Page<Widget>; b: Page<string>; c: Page<Widget[]>; d: Many<Widget> };
    `);

    expect(types).toEqual(
      expect.arrayContaining([
        "Demo.PageWidget",
        "Demo.PageString",
        "Demo.PageWidgetArray",
        "Demo.WidgetList",
      ]),
    );
    expect(codes).toEqual([]);
  });

  it("names inline types from their use and keeps nested namespaces", async () => {
    const { names, types } = await name(`
      namespace Models { model Widget { part: { code: string }; } }
      interface Widgets { @post create(@body w: Models.Widget): void; }
    `);

    expect(types).toEqual(["Demo.Models.Widget", "Demo.Models.WidgetPart"]);
    expect([...names.types.values()][0].file).toBe("Models/Widget.cs");
  });

  it("moves the folders that the SDK leaves out or Windows cannot create", async () => {
    const { types, names } = await name(`
      namespace Obj { model Thing { a: string; } }
      namespace Aux { model Cable { a: string; } }
      namespace Inner { namespace Bin { model Crate { a: string; } } }
      model All { a: Obj.Thing; b: Aux.Cable; c: Inner.Bin.Crate }
      op read(): All;
    `);

    expect(types).toContain("Demo.Obj.Thing");
    expect([...names.types.values()].map((type) => type.file)).toEqual(
      expect.arrayContaining(["Obj_/Thing.cs", "Aux_/Cable.cs", "Inner/Bin/Crate.cs"]),
    );
  });

  it("keeps a type named Streams where nothing is streamed", async () => {
    const { types, codes } = await name("model Streams { a: string; } op read(): Streams;");

    expect(types).toEqual(["Demo.Streams"]);
    expect(codes).toEqual([]);
  });

  it("renames a type named Streams where something is streamed", async () => {
    const { program } = await StreamTester.compile(`@service namespace Demo;
      model Streams { a: string; }
      @get op read(): Streams;
      @route("/lines") @get op lines(): JsonlStream<Streams>;
    `);
    const { types } = assignNames(program, collectModel(program), "Demo");

    expect([...types.values()].map((type) => type.name)).toEqual(["StreamsModel"]);
    expect(program.diagnostics.map((d) => d.code)).toEqual([
      "sheridan-typespec-aspnet/name-collision",
    ]);
  });

  it("gives a body shape the model name unless the model is also generated", async () => {
    const widget = "model Widget { @header etag?: string; name: string; }";

    expect((await name(`${widget} op read(): Widget;`)).types).toEqual(["Demo.Widget"]);
    const both = await name(`${widget} @route("/a") op a(): Widget;
      @route("/b") op b(): { all: Widget[] };`);
    expect(both.types).toContain("Demo.Widget");
    expect(both.types).toContain("Demo.WidgetBody");
    expect(both.codes).toEqual([]);
  });

  it("numbers a clash only with a warning, comparing without case", async () => {
    const { types, codes } = await name(`
      model PageString { a: string; }
      model Pagestring { b: string; }
      op read(): { a: PageString; b: Pagestring };
    `);

    expect(types).toEqual(expect.arrayContaining(["Demo.PageString", "Demo.Pagestring2"]));
    expect(codes).toEqual(["sheridan-typespec-aspnet/name-collision"]);
  });

  it("renames members that clash with their type or each other", async () => {
    const { names, codes } = await name(`
      model Widget { widget: string; a_b: string; aB: string; }
      op read(): Widget;
    `);

    expect([...[...names.members.values()][0].values()]).toEqual(["WidgetProperty", "AB", "AB2"]);
    expect(codes).toEqual(["sheridan-typespec-aspnet/name-collision"]);
  });

  it("avoids namespaces, root namespace parts and common .NET types", async () => {
    const { types, codes } = await name(`
      model Models { a: string; }
      namespace models { model Inner { b: string; } }
      model Task { c: string; }
      model Demo { d: string; }
      op read(): { a: Models; b: models.Inner; c: Task; d: Demo };
    `);

    expect(types).toEqual(
      expect.arrayContaining([
        "Demo.ModelsModel",
        "Demo.Models.Inner",
        "Demo.TaskModel",
        "Demo.DemoModel",
      ]),
    );
    expect(codes.every((code) => code === "sheridan-typespec-aspnet/name-collision")).toBe(true);
  });

  it("keeps types apart from the namespaces of the scaffolded host", async () => {
    const compile = (options: Record<string, unknown>) =>
      EmitterTester.compileAndDiagnose(
        `import "@typespec/http";
        using Http;
        @service @useAuth(NoAuth) namespace Demo;
        model Api { id: string; }
        model Services { id: string; }
        @route("/apis") interface Apis { @get read(): Api; @post create(@body body: Services): void; }
      `,
        { compilerOptions: { options: { "sheridan-typespec-aspnet": options } } },
      );
    const collision = "sheridan-typespec-aspnet/name-collision";

    // `Demo.Api` is the namespace of the host, and `Demo.Services` is nobody's.
    const [{ outputs }, reported] = await compile({});
    expect(reported.map(({ code }) => code)).toEqual([collision]);
    expect(getFile(outputs, "ApiModel.cs")).toContain("record ApiModel");
    expect(getFile(outputs, "Services.cs")).toContain("record Services");

    // Without a host, or with one of another name, nothing is in the way.
    for (const options of [{ "scaffold-host": false }, { "project-name": "Other" }]) {
      const [result, none] = await compile({ "root-namespace": "Demo", ...options });
      expect(none).toEqual([]);
      expect(getFile(result.outputs, "Api.cs")).toContain("record Api");
    }
  });

  it("compares the namespaces of the scaffolded host with their case", async () => {
    const [{ outputs }, reported] = await EmitterTester.compileAndDiagnose(`
      import "@typespec/http";
      using Http;
      @service @useAuth(NoAuth) namespace Demo;
      model API { id: string; }
      @route("/apis") interface Apis { @get read(): API; }
    `);
    expect(reported).toEqual([]);
    expect(getFile(outputs, "API.cs")).toContain("record API");
  });

  it("keeps types apart from the namespaces of stubs below the root", async () => {
    const [{ outputs }, reported] = await EmitterTester.compileAndDiagnose(`
      import "@typespec/http";
      using Http;
      @service @useAuth(NoAuth) namespace Demo;
      namespace Api.Services { model Pets { id: string; } }
      namespace Pets {
        @route("/pets") interface Cats { @post create(@body p: Demo.Api.Services.Pets): void; }
      }
    `);
    expect(reported.map(({ code }) => code)).toEqual(["sheridan-typespec-aspnet/name-collision"]);
    expect(getFile(outputs, "Api/Services/PetsModel.cs")).toContain("record PetsModel");
  });

  it("avoids record members and keeps inherited names", async () => {
    const { names, codes } = await name(`
      @discriminator("kind") model Pet { kind: string; name: string; }
      model Cat extends Pet { kind: "cat"; Name: string; equals: boolean; }
      op read(): Pet;
    `);

    expect([...[...names.members.values()][1].values()]).toEqual([
      "Kind",
      "Name2",
      "EqualsProperty",
    ]);
    expect(codes).toEqual(["sheridan-typespec-aspnet/name-collision"]);
  });

  it("reports a member of an enum whose name has to be numbered", async () => {
    const [{ outputs }, reported] = await EmitterTester.compileAndDiagnose(`
      @service namespace Demo;
      enum Color { \`foo-bar\`, fooBar }
      model Widget { color: Color; }
      op read(): Widget;
    `);

    expect(reported.map(({ code }) => code)).toContain("sheridan-typespec-aspnet/name-collision");
    expect(getFile(outputs, "Color.cs")).toContain("FooBar2");
  });

  it("keeps the namespaces of versions whose names differ only in punctuation apart", async () => {
    const [{ outputs }, reported] = await EmitterTester.compileAndDiagnose(`
      import "@typespec/http";
      import "@typespec/versioning";
      using Http;
      using Versioning;
      @service @useAuth(NoAuth) @versioned(Versions) namespace Demo;
      enum Versions { v1_0: "1.0", v10: "10" }
      model Widget { id: string; }
      @route("/widgets") interface Widgets { @get read(): Widget; }
    `);

    expect(reported.map(({ message }) => message)).toEqual([
      'The C# name "V10" is already used, so "V10_2" is used instead. Rename one in the spec.',
    ]);
    expect(getFile(outputs, "V10/Widget.cs")).toContain("record Widget");
    expect(getFile(outputs, "V10_2/Widget.cs")).toContain("record Widget");
  });

  it("keeps inline types of template instances apart without numbers", async () => {
    const { types, codes } = await name(`
      model A { a: string; } model B { b: string; }
      model Page<T> { meta: { count: int32 }; item: T; }
      op read(): { a: Page<A>; b: Page<B> };
    `);

    expect(types).toEqual(expect.arrayContaining(["Demo.PageAMeta", "Demo.PageBMeta"]));
    expect(codes).toEqual([]);
  });

  it("shortens names too long for a file and avoids reserved file names", async () => {
    const long = "A".repeat(260);
    const { names, codes } = await name(`
      model ${long} { a: string; } model Con { b: string; }
      op read(): { a: ${long}; b: Con };
    `);
    const files = [...names.types.values()].map((type) => type.file);

    expect(files.every((file) => file.length <= 203)).toBe(true);
    expect(files).toContain("Con_.cs");
    expect(codes).toEqual(["sheridan-typespec-aspnet/name-too-long"]);
  });

  it("lowers leading capitals in parameter names", () => {
    expect(["URL", "URLValue", "ID", "Name"].map(parameterName)).toEqual([
      "url",
      "urlValue",
      "id",
      "name",
    ]);
  });

  it("is the same on every run", async () => {
    const spec = "model A { b: { c: string }; } op read(): A;";

    expect((await name(spec)).types).toEqual((await name(spec)).types);
  });
});
