// Pages link to one another from the root, as in "/quick-start/". Where the site is served under a
// path, such as a GitHub Pages project site, that path is put before each of those links.
const attributes = { a: "href", img: "src" };

/** A Sätteri plugin putting `base` before each link and image address that starts at the root. */
export function baseLinks(base) {
  const prefix = base.replace(/\/$/, "");
  // A plain object, so that nothing depends on the version of Sätteri the processor runs it with.
  return {
    name: "base-links",
    element: {
      filter: Object.keys(attributes),
      visit(node, context) {
        const name = attributes[node.tagName];
        const address = node.properties[name];
        if (typeof address !== "string") return;
        // An address starting with "//" names another site.
        if (!/^\/(?!\/)/.test(address) || address.startsWith(`${prefix}/`)) return;
        context.setProperty(node, name, `${prefix}${address}`);
      },
    },
  };
}
