// Faults other C# server emitters had, each from a microsoft/typespec issue, and a large spec in
// the shape of an Azure Resource Manager one. `npm run compile:samples` also builds both specs.
import { ok, strictEqual } from "node:assert";
import { readFileSync } from "node:fs";
import { beforeAll, describe, it } from "vitest";
import { emit, getFile } from "./utils.js";

const sample = (name: string) =>
  readFileSync(new URL(`../samples/${name}/main.tsp`, import.meta.url), "utf8");

/** The C# files of the generated project, by the name after its folder. */
function sources(outputs: Record<string, string>): [string, string][] {
  return Object.entries(outputs).filter(([path]) => path.endsWith(".cs"));
}

/** A name made by numbering, such as `Model13`, in place of one saying what the type is. */
const numbered = /\b(?:class|record|interface|enum|struct|union) (?:Model|Union|Anonymous)\d+\b/;

/**
 * References outside the framework and what the spec generates, whether by a `using` or by a name
 * written in full.
 */
function strangers(outputs: Record<string, string>, root: string): string[] {
  const known = new RegExp(`^(System|Microsoft|${root.replaceAll(".", "\\.")})(\\.|$)`);
  return sources(outputs).flatMap(([path, text]) =>
    [...text.matchAll(/(?:^using (?:static )?(?:global::)?|global::)([\w.]+)/gm)]
      .map(([, name]) => name)
      .filter((name) => !known.test(name))
      .map((name) => `${path}: ${name}`),
  );
}

describe("regressions", () => {
  let outputs: Record<string, string>;
  const file = (name: string) => getFile(outputs, name);

  beforeAll(async () => {
    outputs = await emit(sample("regressions"));
  });

  // The fault was in a new project, which only `npm run compile:samples` builds. The snapshot of
  // its `Program.cs` in test/scaffold.test.ts holds no namespace statement.
  it("12618: no generated file declares a second namespace", () => {
    ok(file("Widget.cs").includes("record Widget"));
    for (const [path, text] of sources(outputs)) {
      const namespaces = text.match(/^namespace [\w.]+;/gm) ?? [];
      ok(namespaces.length <= 1, `${path} declares ${namespaces.length} namespaces`);
    }
  });

  it("12366: an update returns its model, and a list the type it declares", () => {
    ok(file("FoosUpdateResult.cs").includes("record Ok(global::Regressions.Foo Body)"));
    ok(file("FoosListByParentResult.cs").includes("global::Regressions.ListResultFoo Body"));
    ok(file("ListResultFoo.cs").includes("record ListResultFoo"));
    for (const name of ["IFoosService.cs", "FoosUpdateResult.cs", "FoosListByParentResult.cs"]) {
      ok(!/Json(Node|Element|Object)/.test(file(name)), `${name} is loosely typed`);
    }
  });

  it("12365: only a value of any type is read as any JSON", () => {
    const model = file("ErrorAdditionalInfo.cs");
    ok(model.includes("public string? Type"));
    ok(model.includes("global::System.Text.Json.JsonElement? Info"));
    strictEqual(model.match(/JsonElement/g)!.length, 1);
    ok(!model.includes("JsonNode"));
  });

  it("12367: an open union keeps the values of the unions it holds", () => {
    const state = file("ProvisioningState.cs");
    for (const value of [
      "Accepted",
      "Creating",
      "Updating",
      "Deleting",
      "Succeeded",
      "Failed",
      "Canceled",
    ]) {
      ok(state.includes(`${value} => new("${value}")`), `${value} is missing`);
    }
  });

  it("11733: lists and dictionaries of dictionaries are typed in full", () => {
    const model = file("Dataset.cs");
    const row = "Dictionary<string, global::System.Text.Json.JsonElement>";
    ok(model.includes(`${row}[] Rows`));
    ok(model.includes(`${row}[][] Nested`));
    ok(!/\bJson(Node|Object)\b/.test(model));
  });

  it("11448: a type written without a name is named after its use", () => {
    ok(file("OperationsStartRequest.cs").includes("record OperationsStartRequest"));
    ok(file("OperationsStartResponse.cs").includes("record OperationsStartResponse"));
    ok(file("OperationsCheckResponseResult.cs").includes("record OperationsCheckResponseResult"));
    for (const [path, text] of sources(outputs)) {
      ok(!numbered.test(text), `${path} declares a numbered name`);
    }
  });

  it("11446: refers to no namespace that is not generated", () => {
    ok(file("Empty.cs").includes("record Empty"));
    strictEqual(strangers(outputs, "Regressions").join("\n"), "");
  });
});

describe("a large Resource Manager spec", () => {
  let outputs: Record<string, string>;
  const file = (name: string) => getFile(outputs, name);

  beforeAll(async () => {
    outputs = await emit(sample("resource-manager"));
  });

  it.each(["V20240101", "V20250101Preview"])("generates every resource of %s", (version) => {
    for (const name of ["Factory", "Line", "Machine", "Warehouse"]) {
      ok(file(`${version}/${name}.cs`).includes(`record ${name}`));
    }
    for (const name of ["Factories", "Lines", "Machines", "Warehouses"]) {
      ok(file(`${version}/Resources/I${name}Service.cs`).includes(`interface I${name}Service`));
    }
    ok(file(`${version}/IOperationsService.cs`).includes("interface IOperationsService"));
    const state = file(`${version}/CommonTypes/ProvisioningState.cs`);
    for (const value of ["Succeeded", "Failed", "Canceled", "Accepted", "Provisioning"]) {
      ok(state.includes(`${value} => new("${value}")`), `${value} is missing`);
    }
  });

  it("adds a property from the version that adds it", () => {
    ok(!file("V20240101/FactoryProperties.cs").includes("Region"));
    ok(file("V20250101Preview/FactoryProperties.cs").includes("Region"));
  });

  it("numbers no name and refers to no unknown namespace", () => {
    for (const [path, text] of sources(outputs)) {
      ok(!numbered.test(text), `${path} declares a numbered name`);
    }
    strictEqual(strangers(outputs, "Contoso.Management").join("\n"), "");
  });
});

describe("a union of unions of values", () => {
  it.each([
    ["numbers and any string", `enum Level { low: 1, high: 2 } union Outer { Level, string }`],
    [
      "enums of strings and of numbers",
      `enum Colour { red, green } enum Level { low: 1, high: 2 } union Outer { Colour, Level }`,
    ],
    ["number literals and any string", `union Level { 1, 2 } union Outer { Level, string }`],
    ["one case alone", `enum Colour { red, green } union Outer { Colour }`],
  ])("stays a C# union of %s", async (_, types) => {
    const outputs = await emit(
      `import "@typespec/http"; using Http; @service namespace Demo; ${types}
       model M { value: Outer } @get op read(): M;`,
    );
    ok(getFile(outputs, "Outer.cs").includes("public union Outer("));
  });

  const spec = (types: string) =>
    `import "@typespec/http"; using Http; @service namespace Demo; ${types}
     model M { value: Outer } @get op read(): M;`;

  it("is one closed enum where every value is written, each once", async () => {
    const outputs = await emit(
      spec(
        `enum Colour { red, green } union Inner { "red", "blue" } union Outer { Colour, Inner }`,
      ),
    );
    const outer = getFile(outputs, "Outer.cs");
    ok(outer.includes("public enum Outer"));
    strictEqual(outer.match(/JsonStringEnumMemberName/g)!.length, 3);
  });

  it("is an open set where any of them allows any string", async () => {
    const outputs = await emit(spec(`union Inner { string, "a" } union Outer { "b", Inner }`));
    const outer = getFile(outputs, "Outer.cs");
    ok(outer.includes("IOpenString"));
    ok(outer.includes('A => new("a")') && outer.includes('B => new("b")'));
  });
});
