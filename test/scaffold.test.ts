import { resolvePath } from "@typespec/compiler";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HttpTester } from "./tester.js";

const Emitter = HttpTester.emit("sheridan-typespec-aspnet");
const spec = "@service namespace Acme.Shop; op read(): string;";

async function compile(options: Record<string, unknown> = {}, files: Record<string, string> = {}) {
  const [result, diagnostics] = await Emitter.compileAndDiagnose(
    { "main.tsp": spec, ...files },
    { compilerOptions: { options: { "sheridan-typespec-aspnet": options } } },
  );
  /** A file of the host folder, or undefined when there is none. */
  async function host(path: string): Promise<string | undefined> {
    const { program } = result;
    try {
      return (await program.host.readFile(resolvePath(program.projectRoot, "server", path))).text;
    } catch {
      return undefined;
    }
  }
  return { result, diagnostics, host };
}

describe("scaffolding", () => {
  it("writes a solution that holds the host and the generated project", async () => {
    const { result, host } = await compile();

    expect(Object.keys(result.outputs)).toContain("Acme.Shop.Generated/Acme.Shop.Generated.csproj");
    const solution = await host("Acme.Shop.slnx");
    expect(solution).toContain('<Project Path="Acme.Shop.Api/Acme.Shop.Api.csproj" />');
    expect(solution).toContain("Acme.Shop.Generated.csproj");
    expect(solution).not.toContain("Tests");
    await expect(await host("Acme.Shop.Api/Program.cs")).toMatchFileSnapshot(
      "snapshots/Program.cs",
    );
    expect(await host("Acme.Shop.Api/Acme.Shop.Api.csproj")).toMatch(
      /ProjectReference Include="\.\.\/\.\.\/.*Acme\.Shop\.Generated\.csproj"/,
    );
  });

  it("starts a new host in development and ignores its build output", async () => {
    const { host } = await compile();

    const settings = await host("Acme.Shop.Api/Properties/launchSettings.json");
    const { profiles } = JSON.parse(settings!);
    expect(Object.keys(profiles)).toEqual(["http", "https"]);
    for (const profile of Object.values(profiles)) {
      expect(profile).toMatchObject({
        environmentVariables: { ASPNETCORE_ENVIRONMENT: "Development" },
      });
    }
    expect(await host(".gitignore")).toBe("bin/\nobj/\n");
  });

  it.each(["minimal", "controllers"])(
    "enforces HTTPS outside development, unless settings say otherwise: %s",
    async (style) => {
      const { host } = await compile({ style });

      expect(await host("Acme.Shop.Api/Program.cs")).toContain(
        [
          'if (!app.Environment.IsDevelopment() && app.Configuration.GetValue("EnforceHttps", true))',
          "{",
          "    app.UseHsts();",
          "    app.UseHttpsRedirection();",
          "}",
          "",
          "app.UseAcmeShopApi();",
        ].join("\n"),
      );
      const settings = await host("Acme.Shop.Api/appsettings.json");
      expect(JSON.parse(settings!)).toMatchObject({ EnforceHttps: true });
    },
  );

  it("adds a test project when asked", async () => {
    const { host } = await compile({ "scaffold-tests": true });

    expect(await host("Acme.Shop.slnx")).toContain("Acme.Shop.Api.Tests.csproj");
    expect(await host("Acme.Shop.Api.Tests/SetupTests.cs")).toContain("AddAcmeShopApi()");
  });

  // Dependabot raises only the versions of the test projects.
  it("refers to the package versions the test projects use", async () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
    const versions = (text: string) =>
      Object.fromEntries(
        [
          ...text.matchAll(/<Package(?:Reference|Version) Include="([^"]+)" Version="([^"]+)"/g),
        ].map(([, name, version]) => [name, version]),
      );
    const tested = versions(read("dotnet/Directory.Packages.props"));

    const { result, host } = await compile(
      { "scaffold-tests": true },
      { "main.tsp": `@useAuth(BearerAuth) ${spec}` },
    );
    const generated = versions(result.outputs["Acme.Shop.Generated/Acme.Shop.Generated.csproj"]!);
    const tests = versions((await host("Acme.Shop.Api.Tests/Acme.Shop.Api.Tests.csproj"))!);
    const documented = versions(read("../website/src/content/docs/regeneration.md"));

    expect(Object.keys(generated)).toHaveLength(3);
    expect(Object.keys(tests)).toHaveLength(3);
    expect(tested).toMatchObject({ ...generated, ...tests });
    expect(documented).toEqual(generated);
  });

  it("leaves a file of the developer as it is", async () => {
    const { host } = await compile({}, { "server/Acme.Shop.Api/Program.cs": "mine" });

    expect(await host("Acme.Shop.Api/Program.cs")).toBe("mine");
    expect(await host("Acme.Shop.Api/appsettings.json")).toBeDefined();
  });

  it.each(["Acme.Shop.Api.csproj", "Program.cs"])(
    "leaves how an existing host starts alone: %s",
    async (file) => {
      const { host } = await compile({}, { [`server/Acme.Shop.Api/${file}`]: "mine" });

      expect(await host("Acme.Shop.Api/Properties/launchSettings.json")).toBeUndefined();
      expect(await host(".gitignore")).toBeUndefined();
    },
  );

  it("writes no host when scaffolding is off", async () => {
    const { host, result } = await compile({ "scaffold-host": false });

    expect(await host("Acme.Shop.slnx")).toBeUndefined();
    expect(Object.keys(result.outputs)).toContain("Acme.Shop.Generated/AcmeShopApiExtensions.cs");
  });

  it.each([
    [{ "host-output-dir": "{project-root}/server" }, "server/Acme.Shop.Api/gen"],
    [{ "root-namespace": "Program.Api" }, undefined],
  ])("writes nothing when the host cannot build: %o", async (options, output) => {
    const [result, diagnostics] = await Emitter.compileAndDiagnose(spec, {
      compilerOptions: {
        options: {
          "sheridan-typespec-aspnet": {
            ...options,
            ...(output && {
              "host-output-dir": "/server",
              "emitter-output-dir": `/${output}`,
            }),
          },
        },
      },
    });

    expect(diagnostics.some((d) => d.severity === "error")).toBe(true);
    expect(result.outputs).toEqual({});
  });
});
