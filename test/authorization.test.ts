import { describe, expect, it } from "vitest";
import { collectModel } from "../dist/src/model/collect.js";
import type { OperationModel } from "../dist/src/model/types.js";
import { HttpTester } from "./tester.js";

const Tester = HttpTester.import("sheridan-typespec-aspnet").using("AspNet");

async function resolve(code: string) {
  const [{ program }, compiled] = await Tester.compileAndDiagnose(code);
  const model = collectModel(program);
  const found = [...compiled, ...program.diagnostics].map((diagnostic) =>
    diagnostic.code.replace("sheridan-typespec-aspnet/", ""),
  );
  const operations = model.services.flatMap((s) => s.groups).flatMap((g) => g.operations);
  return { operations, errors: [...new Set(found)] };
}

const service = "@service namespace Demo;";

async function one(code: string): Promise<OperationModel> {
  const { operations, errors } = await resolve(`${service} ${code}`);
  expect(errors).toEqual([]);
  expect(operations).toHaveLength(1);
  return operations[0];
}

const role = (...values: string[]) => ({ kind: "role", values });
const scope = (...values: string[]) => ({ kind: "scope", values });

const bearer = "@useAuth(BearerAuth)";
const open = "@useAuth(NoAuth)";

/** A parent namespace around one operation. */
const nest = (parent: string, child: string) =>
  `${parent} namespace Parent { ${child} op x(): void; }`;

// The table of ADR 0093, row by row.
describe("who may call an operation", () => {
  it.each([
    ["signed in", nest(bearer, ""), []],
    ["an inherited role", nest(`${bearer} @requiresRole("a")`, ""), [role("a")]],
    [
      "a parent's and its own role",
      nest(`${bearer} @requiresRole("a")`, '@requiresRole("b")'),
      [role("a"), role("b")],
    ],
    [
      "a role declared twice, once",
      nest(`${bearer} @requiresRole("a")`, '@requiresRole("a") @requiresRole("a")'),
      [role("a")],
    ],
    [
      "a role and either scope",
      nest(`${bearer} @requiresRole("a")`, '@requiresScope("s", "t")'),
      [role("a"), scope("s", "t")],
    ],
    ["signed in below NoAuth", nest(open, bearer), []],
    [
      "a role above NoAuth",
      `@requiresRole("a") namespace Top { ${nest(open, bearer)} }`,
      [role("a")],
    ],
    ["signed in when nothing is declared", "op x(): void;", []],
    ["a role when nothing is declared", '@requiresRole("a") op x(): void;', [role("a")]],
    [
      "the role of an extended interface",
      `${bearer} @requiresRole("a") interface Base<T> { x(): T; } interface Child extends Base<void> {}`,
      [role("a")],
    ],
    [
      "the role of an operation copied with is",
      `namespace Kept { @requiresRole("a") op source<T>(): T; } op x is Kept.source<void>;`,
      [role("a")],
    ],
  ])("requires %s", async (_, code, requirements) => {
    const { operations, errors } = await resolve(`${service} ${code}`);

    expect(errors).toEqual([]);
    const found = operations.find((o) => o.name === "x")!;
    expect(found.anonymous).toBe(false);
    expect(found.requirements).toEqual(requirements);
  });

  it.each([
    ["NoAuth below a role", nest(`${bearer} @requiresRole("a")`, open)],
    [
      "NoAuth as an alternative below a role",
      nest(`${bearer} @requiresRole("a")`, "@useAuth(NoAuth | BearerAuth)"),
    ],
    ["NoAuth on a parent", nest(open, "")],
    ["a role above an inherited NoAuth", `@requiresRole("a") namespace Top { ${nest(open, "")} }`],
  ])("lets anyone call with %s", async (_, code) => {
    const found = await one(code);

    expect(found.anonymous).toBe(true);
    expect(found.requirements).toEqual([]);
  });

  it.each([
    [
      "NoAuth and a role on the operation",
      nest(bearer, `${open} @requiresRole("b")`),
      "requirement-on-anonymous",
    ],
    ["a role below NoAuth", nest(open, '@requiresRole("a")'), "requirement-on-anonymous"],
    [
      "a role on an interface below NoAuth",
      `${open} namespace Parent { @requiresRole("a") interface I { x(): void; } }`,
      "requirement-on-anonymous",
    ],
    [
      "a role on a namespace between NoAuth and the operation",
      `${open} namespace Parent { @requiresRole("a") namespace Inner { op x(): void; } }`,
      "requirement-on-anonymous",
    ],
    [
      "NoAuth and a role on one declaration, overridden below",
      nest(`${open} @requiresRole("a")`, bearer),
      "requirement-on-anonymous",
    ],
    [
      "NoAuth together with a scheme",
      nest(bearer, "@useAuth([NoAuth, BearerAuth])"),
      "combined-no-auth",
    ],
    ["no scheme at all", nest(bearer, "@useAuth([])"), "empty-authentication"],
    ["a role decorator naming no role", "@requiresRole op x(): void;", "empty-requirement"],
    ["an empty role", '@requiresRole("") op x(): void;', "empty-requirement"],
    ["an empty claim type", '@requiresClaim("") op x(): void;', "empty-requirement"],
    ["an empty claim value", '@requiresClaim("t", "") op x(): void;', "empty-requirement"],
    ["a blank role", '@requiresRole(" ") op x(): void;', "empty-requirement"],
    ["a scope holding a space", '@requiresScope("a b") op x(): void;', "empty-requirement"],
    ["a scope decorator naming no scope", "@requiresScope op x(): void;", "empty-requirement"],
    ["a policy decorator naming no policy", "@requiresPolicy op x(): void;", "empty-requirement"],
  ])("refuses %s", async (_, code, expected) => {
    const { errors } = await resolve(`${service} ${code}`);

    expect(errors).toEqual([expected]);
  });

  it.each([
    ["plain", 'interface Base { @route("/g") x(): void; }', "Lib.Base"],
    ["templated", 'interface Base<T> { @route("/g") x(): T; }', "Lib.Base<void>"],
  ])(
    "applies the service's role to an operation of a %s interface from elsewhere",
    async (_, base, used) => {
      const { operations, errors } = await resolve(`
      namespace Lib { ${base} }
      @service ${bearer} @requiresRole("d") namespace Demo {
        interface Child extends ${used} {}
      }
    `);

      expect(errors).toEqual([]);
      expect(operations.find((o) => o.name === "x")!.requirements).toEqual([role("d")]);
    },
  );

  it("refuses to drop a role around an interface that extends an anonymous one", async () => {
    const { errors } = await resolve(`
      ${open} namespace Lib { interface Base { @route("/g") x(): void; } }
      @service ${bearer} @requiresRole("d") namespace Demo { interface Child extends Lib.Base {} }
    `);

    expect(errors).toEqual(["requirement-on-anonymous", "unapplied-authentication"]);
  });

  it.each([
    [
      "an interface it extends",
      `@service ${open} namespace Demo { ${bearer} interface Base { @route("/g") x(): void; }
        @route("/c") interface Child extends Base {} }`,
    ],
    [
      "the namespace of what it copies",
      `@service ${open} namespace Demo { op x is Lib.source; }
        ${bearer} namespace Lib { @route("/g") op source(): void; }`,
    ],
    [
      "an interface whose operation it copies",
      `@service ${open} namespace Demo { op x is Lib.Base.source; }
        namespace Lib { ${bearer} interface Base { @route("/g") source(): void; } }`,
    ],
    [
      "the namespace around its interface",
      `@service ${bearer} namespace Demo { interface Child extends Lib.Base {} }
        ${open} namespace Lib { interface Base { @route("/g") x(): void; } }`,
    ],
  ])("warns when a namespace opens what asks for a sign-in on %s", async (_, code) => {
    const { errors } = await resolve(code);

    expect(errors).toEqual(["unapplied-authentication"]);
  });

  it.each(["op", "interface"])("says nothing when NoAuth is on the %s itself", async (where) => {
    const { errors } = await resolve(`
      @service ${open} namespace Demo {
        ${bearer} interface Base { @route("/g") x(): void; }
        ${where === "interface" ? open : ""} @route("/c") interface Child extends Base {}
      }
      ${where === "op" ? `@@useAuth(Demo.Child.x, NoAuth);` : ""}
    `);

    expect(errors).toEqual([]);
  });

  it("refuses the service's NoAuth for an operation it is not around", async () => {
    const { errors } = await resolve(`
      @service ${open} namespace Demo { interface Child extends Lib.Base {} }
      namespace Lib { interface Base { @route("/g") x(): void; } }
    `);

    expect(errors).toEqual(["unread-anonymous"]);
  });

  it("copies with is only what the operation itself declares", async () => {
    const { operations, errors } = await resolve(`
      ${service}
      namespace Kept { @requiresRole("i") interface L { @route("/s") source<T>(): T; } }
      op x is Kept.L.source<void>;
    `);

    expect(errors).toEqual(["unapplied-requirement"]);
    expect(operations.find((o) => o.name === "x")!.requirements).toEqual([]);
  });

  it.each([
    ["anyone", open, ""],
    ["any signed-in caller", bearer, ""],
  ])("warns when a copy leaves %s past a role around its source", async (_, auth, extra) => {
    const { errors } = await resolve(`
      @service ${auth} namespace Demo { ${extra} op x is Lib.source; }
      @requiresRole("a") namespace Lib { @route("/g") op source(): void; }
    `);

    expect(errors).toEqual(["unapplied-requirement"]);
  });

  it("warns when a copy of a template operation leaves an interface's sign-in", async () => {
    const { errors } = await resolve(`
      @service ${open} namespace Demo { op x is Lib.Base.source<void>; }
      namespace Lib { ${bearer} interface Base { @route("/g") source<T>(): T; } }
    `);

    expect(errors).toEqual(["unapplied-authentication"]);
  });

  it("says nothing when the copy declares what it would leave behind", async () => {
    const { errors } = await resolve(`
      @service ${bearer} namespace Demo { @requiresRole("a") op x is Lib.source; }
      @requiresRole("a") namespace Lib { @route("/g") op source(): void; }
    `);

    expect(errors).toEqual([]);
  });

  it.each([
    ["a requirement", '@requiresRole("x")'],
    ["anonymous calls", open],
  ])("refuses an overload on the same route declaring %s", async (_, declared) => {
    const { errors } = await resolve(`
      ${service}
      @route("/o") @post op base(@body body: string | int32): void;
      @overload(base) ${declared} @route("/o") @post op small(@body body: string): void;
    `);

    expect(errors).toContain("overload-authorization");
  });

  it("says what is wrong without the emitter collecting a model", async () => {
    const [, diagnostics] = await Tester.compileAndDiagnose(
      `${service} @requiresRole("a") ${open} op x(): void;`,
    );

    expect(diagnostics.map((d) => d.code)).toContain(
      "sheridan-typespec-aspnet/requirement-on-anonymous",
    );
  });

  it("applies a namespace above two services to both", async () => {
    const { operations, errors } = await resolve(`
      @requiresRole("a") namespace Outer {
        @service namespace One { @route("/one") op x(): void; }
        @service namespace Two { @route("/two") op y(): void; }
      }
    `);

    expect(errors).toEqual([]);
    expect(operations.map((o) => o.requirements)).toEqual([[role("a")], [role("a")]]);
  });

  it("keeps values whole, and a claim with none", async () => {
    const found = await one(
      '@requiresRole("a,b") @requiresPolicy("p", "q") @requiresClaim("tenant") @requiresClaim("level", "1", "2") @requiresClaim("level", "2", "1") op x(): void;',
    );

    expect(found.requirements).toHaveLength(4);
    expect(found.requirements).toContainEqual(role("a,b"));
    expect(found.requirements).toContainEqual({ kind: "policy", values: ["p", "q"] });
    expect(found.requirements).toContainEqual({ kind: "claim", claim: "tenant", values: [] });
    expect(found.requirements).toContainEqual({
      kind: "claim",
      claim: "level",
      values: ["1", "2"],
    });
  });

  // The alternatives of the table of ADR 0094 are kept for the server to enforce.
  it("keeps the scopes of each way to sign in", async () => {
    const found = await one(`
      model Flows { type: OAuth2FlowType.clientCredentials; tokenUrl: "https://example.com/token"; }
      @useAuth(OAuth2Auth<[Flows], ["r"]> | ApiKeyAuth<ApiKeyLocation.header, "key">)
      @requiresRole("a") op x(): void;
    `);

    expect(found.auth.map((o) => o.requirements.map((r) => r.scopes))).toEqual([[["r"]], [[]]]);
    expect(found.requirements).toEqual([role("a")]);
  });
});
