// Spike: Alloy C# has no union declaration, so this renders one with a small custom component.
// Run from the repository root: node spikes/csharp-unions/alloy-union.mjs
import * as core from "@alloy-js/core";
import { createComponent as h } from "@alloy-js/core/jsx-runtime";
import * as cs from "@alloy-js/csharp";

function UnionDeclaration(props) {
  const symbol = cs.createNamedTypeSymbol(props.name, "struct", {
    refkeys: props.refkey,
    namePolicy: cs.useCSharpNamePolicy().for("struct"),
  });
  const scope = cs.createClassScope(symbol);
  return h(core.Declaration, {
    symbol,
    get children() {
      return [
        "public union ",
        h(cs.Name, {}),
        "(",
        h(core.For, { each: props.cases, joiner: ", ", children: (reference) => reference }),
        ")",
        h(core.Block, {
          newline: true,
          get children() {
            return h(core.Scope, {
              value: scope,
              get children() {
                return props.children;
              },
            });
          },
        }),
      ];
    },
  });
}

const ok = core.refkey();
const notFound = core.refkey();
const result = core.refkey();

const tree = h(core.Output, {
  namePolicy: cs.createCSharpNamePolicy(),
  get children() {
    return [
      h(cs.Namespace, {
        name: "Demo.Contracts",
        get children() {
          return h(cs.SourceFile, {
            path: "Contracts.cs",
            get children() {
              return h(UnionDeclaration, {
                name: "ReadWidgetResult",
                refkey: result,
                cases: [ok, notFound],
                get children() {
                  return [
                    h(cs.RecordDeclaration, { public: true, name: "Ok", refkey: ok }),
                    "\n",
                    h(cs.RecordDeclaration, { public: true, name: "NotFound", refkey: notFound }),
                  ];
                },
              });
            },
          });
        },
      }),
      h(cs.Namespace, {
        name: "Demo.Services",
        get children() {
          return h(cs.SourceFile, {
            path: "IWidgetsService.cs",
            get children() {
              return h(cs.InterfaceDeclaration, {
                public: true,
                name: "IWidgetsService",
                get children() {
                  return h(cs.InterfaceMethod, {
                    name: "Read",
                    returns: core.code`System.Threading.Tasks.Task<${result}>`,
                  });
                },
              });
            },
          });
        },
      }),
    ];
  },
});

function print(directory) {
  for (const entry of directory.contents) {
    if (entry.kind === "directory") print(entry);
    else console.log(`// --- ${entry.path}\n${entry.contents}`);
  }
}
print(core.render(tree));
