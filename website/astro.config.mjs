// The deploy workflow says where the site is served with DOCS_SITE and DOCS_BASE. Without them, as
// in CI and on your machine, it is built to be served from the root (ADR 0118).
import { satteri } from "@astrojs/markdown-satteri";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";
import { baseLinks } from "./scripts/base-links.mjs";

const site = process.env.DOCS_SITE || undefined;
const base = process.env.DOCS_BASE || "/";

export default defineConfig({
  site,
  base,
  markdown: {
    processor: satteri({ hastPlugins: base === "/" ? [] : [baseLinks(base)] }),
  },
  integrations: [
    // Stands in for the sitemap that Starlight adds, which needs the site's address
    // and warns without it.
    ...(site ? [] : [{ name: "@astrojs/sitemap", hooks: {} }]),
    starlight({
      title: "Sheridan.Typespec.Aspnet",
      description: "A TypeSpec emitter for ASP.NET Core servers in C#.",
      plugins: [starlightLinksValidator()],
      // `404.md` is the page. Starlight's own route for it conflicts with it.
      disable404Route: true,
      customCss: ["./src/styles/typespec.css"],
      components: {
        Hero: "./src/components/Hero.astro",
        SiteTitle: "./src/components/SiteTitle.astro",
        ThemeSelect: "./src/components/ThemeSelect.astro",
      },
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/two4suited/Sheridan.Typespec.Aspnet",
        },
      ],
      sidebar: [
        {
          label: "Getting started",
          items: [
            { slug: "quick-start" },
            { slug: "options" },
            { slug: "regeneration" },
            { slug: "migrating" },
          ],
        },
        {
          label: "Guides",
          items: [
            { slug: "models" },
            { slug: "service-layer" },
            { slug: "minimal-api" },
            { slug: "controllers" },
            { slug: "authorization" },
            { slug: "https" },
            { slug: "versioning" },
            { slug: "pagination" },
            { slug: "files" },
            { slug: "streaming" },
            { slug: "native-aot" },
          ],
        },
        { label: "Examples", items: [{ slug: "samples" }, { slug: "petstore" }] },
        {
          label: "Reference",
          items: [
            { slug: "diagnostics" },
            { slug: "conformance" },
            { slug: "compatibility" },
            { slug: "architecture", label: "Architecture" },
          ],
        },
        { label: "Releases", items: [{ autogenerate: { directory: "releases" } }] },
        {
          label: "Decision records",
          collapsed: true,
          items: [{ autogenerate: { directory: "decisions" } }],
        },
        {
          label: "Sheridan.Aspire.Platform",
          link: "https://brianpsheridan.com/Sheridan.Aspire.Platform/",
        },
      ],
    }),
  ],
});
