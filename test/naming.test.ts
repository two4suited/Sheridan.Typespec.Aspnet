import { describe, expect, it } from "vitest";
import { collectModel } from "../dist/src/model/collect.js";
import { parameterName, pascalCase } from "../dist/src/naming/identifiers.js";
import { assignNames } from "../dist/src/naming/names.js";
import { HttpTester } from "./tester.js";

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
