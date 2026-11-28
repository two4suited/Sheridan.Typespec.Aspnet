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
    expect([parameterName("Id"), parameterName("class")]).toEqual(["id", "@class"]);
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
    expect(codes).toEqual(["typespec-aspnet/name-collision"]);
  });

  it("renames members that clash with their type or each other", async () => {
    const { names, codes } = await name(`
      model Widget { widget: string; a_b: string; aB: string; }
      op read(): Widget;
    `);

    expect([...[...names.members.values()][0].values()]).toEqual(["WidgetProperty", "AB", "AB2"]);
    expect(codes).toEqual(["typespec-aspnet/name-collision"]);
  });

  it("is the same on every run", async () => {
    const spec = "model A { b: { c: string }; } op read(): A;";

    expect((await name(spec)).types).toEqual((await name(spec)).types);
  });
});
