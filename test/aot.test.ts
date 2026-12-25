import { resolvePath } from "@typespec/compiler";
import { expectDiagnostics } from "@typespec/compiler/testing";
import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";
import { getFile } from "./utils.js";

const Emitter = HttpTester.emit("sheridan-typespec-aspnet");
const spec = `@service @useAuth(NoAuth) namespace Demo;
  enum Kind { small, large }
  model Widget { id: string; @maxLength(5) name: string; kind: Kind; size?: Kind; tags?: string[]; labels?: Record<Widget>; }
  @route("/widgets") interface Widgets {
    @get list(): Widget[];
    @post create(@body widget: Widget): Widget;
  }`;

async function compile(options: Record<string, unknown>, code = spec) {
  const [result, diagnostics] = await Emitter.compileAndDiagnose(code, {
    compilerOptions: { options: { "sheridan-typespec-aspnet": options } },
  });
  async function host(path: string): Promise<string | undefined> {
    const { program } = result;
    try {
      return (await program.host.readFile(resolvePath(program.projectRoot, "server", path))).text;
    } catch {
      return undefined;
    }
  }
  return { outputs: result.outputs, diagnostics, host };
}

describe("aot", () => {
  it("writes nothing for Native AOT by default", async () => {
    const { outputs, host } = await compile({});

    expect(Object.keys(outputs).some((path) => path.endsWith("GeneratedJsonContext.cs"))).toBe(
      false,
    );
    expect(getFile(outputs, "Serialization/JsonSetup.cs")).not.toContain("GeneratedJsonContext");
    expect(getFile(outputs, "Demo.Generated.csproj")).not.toContain(
      "EnableRequestDelegateGenerator",
    );
    expect(await host("Demo.Api/Demo.Api.csproj")).not.toContain("PublishAot");
  });

  it("answers a value the request delegate generator does not throw for", async () => {
    const native = await compile({ aot: true });
    expect(getFile(native.outputs, "DemoApiExtensions.cs")).toContain("throw Unbound(context);");

    const plain = await compile({});
    expect(getFile(plain.outputs, "DemoApiExtensions.cs")).not.toContain("Unbound");
  });

  it("names every type that is read or written as JSON in a context", async () => {
    const { outputs } = await compile({ aot: true });

    const context = getFile(outputs, "Serialization/GeneratedJsonContext.cs");
    for (const type of [
      "global::Demo.Widget",
      "global::Demo.Widget[]",
      "global::Demo.Kind",
      // A value type that may be left out is a type of its own.
      "global::Demo.Kind?",
      "string[]",
      "global::System.Collections.Generic.Dictionary<string, global::Demo.Widget>",
      "string",
    ]) {
      expect(context).toContain(`JsonSerializable(typeof(${type})`);
    }
    expect(context).toContain(
      "internal sealed partial class GeneratedJsonContext : global::System.Text.Json.Serialization.JsonSerializerContext",
    );
    // Put first, so that it is used, with reflection as it was where that is on.
    const setup = getFile(outputs, "Serialization/JsonSetup.cs");
    expect(setup).toContain("TypeInfoResolverChain.Insert(0, GeneratedJsonContext.Default)");
    expect(setup).toContain("JsonSerializer.IsReflectionEnabledByDefault");
  });

  it("names the wrappers of a merge patch, apart for types of one name", async () => {
    const { outputs } = await compile(
      { aot: true },
      `@service @useAuth(NoAuth) namespace Demo;
      namespace Other { model Part { label?: string; count: int32; } }
      model Part { code: string; }
      model Holder { part: Part; other: Other.Part; note: string | null; }
      @route("/holders") interface Holders {
        @patch(#{ implicitOptionality: false }) change(@body patch: MergePatchUpdate<Holder>): void;
      }`,
    );

    const context = getFile(outputs, "Serialization/GeneratedJsonContext.cs");
    const wrappers = context.split("\n").filter((line) => line.includes("Serialization.Optional"));
    expect(wrappers.some((line) => line.includes("OptionalNullable<string>"))).toBe(true);
    const names = wrappers.map((line) => /TypeInfoPropertyName = "(\w+)"/.exec(line)?.[1]);
    expect(names.every(Boolean)).toBe(true);
    expect(new Set(names).size).toBe(names.length);
    // Two types of one name are each held in a wrapper of their own.
    expect(wrappers.filter((line) => /Part\w*>/.test(line)).length).toBeGreaterThanOrEqual(2);
  });

  it("builds routes with the generator, and publishes a new host with Native AOT", async () => {
    const { outputs, host } = await compile({ aot: true });

    expect(getFile(outputs, "Demo.Generated.csproj")).toContain(
      "<EnableRequestDelegateGenerator>true</EnableRequestDelegateGenerator>",
    );
    expect(await host("Demo.Api/Demo.Api.csproj")).toContain("<PublishAot>true</PublishAot>");
  });

  it("makes what Native AOT cannot follow a warning, and binds options at build time", async () => {
    const { outputs } = await compile({ aot: true });

    const project = getFile(outputs, "Demo.Generated.csproj");
    expect(project).toContain("<IsAotCompatible>true</IsAotCompatible>");
    expect(project).toContain(
      "<EnableConfigurationBindingGenerator>true</EnableConfigurationBindingGenerator>",
    );
  });

  it("keeps the properties of the models that a check reads", async () => {
    const { outputs } = await compile(
      { aot: true },
      `@service @useAuth(NoAuth) namespace Demo;
        model Widget { @maxLength(2) code: string; }
        model Empty {}
        model Child extends Widget {}
        @route("/a") @post op a(@body w: Widget): void;
        @route("/b") @post op b(@body e: Empty): void;
        @route("/c") @post op c(@body c: Child): void;`,
    );

    const kept = getFile(outputs, "Validation/ModelsKept.cs");
    expect(kept).toContain("typeof(global::Demo.Widget)");
    expect(kept).toContain("typeof(global::Demo.Child)");
    // The trimmer warns of a type with nothing to keep.
    expect(kept).not.toContain("typeof(global::Demo.Empty)");
    expect(getFile(outputs, "Validation/Attributes.cs")).toContain("ModelsKept.Keep();");
  });

  it("writes results and problems with the type information of the options", async () => {
    const { outputs } = await compile({ aot: true });
    const none = await compile({});

    expect(getFile(outputs, "Responses/Results.cs")).toContain("class JsonBodyHttpResult<T>");
    expect(getFile(outputs, "DemoApiExtensions.cs")).toContain(
      "JsonValues.Info(json, problem.GetType())",
    );
    // Nothing else is generated for it by default.
    expect(getFile(none.outputs, "Responses/Results.cs")).not.toContain("JsonBodyHttpResult");
    expect(Object.keys(none.outputs).some((path) => path.endsWith("ModelsKept.cs"))).toBe(false);
    expect(getFile(none.outputs, "Validation/Attributes.cs")).not.toContain("ModelsKept");
  });

  it("names two types of one name apart", async () => {
    const { outputs } = await compile(
      { aot: true },
      `@service @useAuth(NoAuth) namespace Demo;
        namespace One { model Item { a: string; } }
        namespace Two { model Item { b: string; } }
        op read(): { @body one: One.Item; };
        op write(@body item: Two.Item): void;`,
    );

    const context = getFile(outputs, "Serialization/GeneratedJsonContext.cs");
    expect(context.match(/TypeInfoPropertyName = "(\w+)"/g)).toHaveLength(2);
    expect(new Set(context.match(/TypeInfoPropertyName = "(\w+)"/g)).size).toBe(2);
  });

  it("names a type of the spec apart from what the context has", async () => {
    const { outputs } = await compile(
      { aot: true },
      `@service @useAuth(NoAuth) namespace Demo;
        model Default { a: string; }
        model Options { b: string; }
        model WidgetArray { c: string; }
        model Widget { d: string; }
        @route("/r") @get op read(): { @body w: Widget[]; };
        @route("/a") @post op a(@body one: Default): void;
        @route("/b") @post op b(@body two: Options): void;
        @route("/c") @post op c(@body three: WidgetArray): void;`,
    );

    const context = getFile(outputs, "Serialization/GeneratedJsonContext.cs");
    const names = [...context.matchAll(/TypeInfoPropertyName = "(\w+)"/g)].map((m) => m[1]);
    expect(new Set(names).size).toBe(names.length);
    expect(names).not.toContain("Default");
    expect(names).not.toContain("Options");
    // A model named like the list of another is numbered, and not taken for it.
    expect(names.filter((name) => name.startsWith("Demo_WidgetArray"))).toHaveLength(2);
  });

  it("lists a collection as the models write it with collection-type enumerable", async () => {
    const { outputs } = await compile({ aot: true, "collection-type": "enumerable" });

    const context = getFile(outputs, "Serialization/GeneratedJsonContext.cs");
    expect(context).toContain("IEnumerable<string>");
    expect(context).toContain("Dictionary<string, global::Demo.Widget>");
  });

  it("writes no context for a spec without types", async () => {
    const { outputs } = await compile({ aot: true }, "@service namespace Demo;");

    expect(Object.keys(outputs).some((path) => path.endsWith("GeneratedJsonContext.cs"))).toBe(
      false,
    );
    expect(getFile(outputs, "Serialization/JsonSetup.cs")).not.toContain("GeneratedJsonContext");
  });

  it("refuses controllers, which MVC finds by reflection", async () => {
    const { diagnostics, outputs } = await compile({ aot: true, style: "controllers" });

    expectDiagnostics(diagnostics, { code: "sheridan-typespec-aspnet/aot-needs-minimal-api" });
    expect(outputs).toEqual({});
  });
});
