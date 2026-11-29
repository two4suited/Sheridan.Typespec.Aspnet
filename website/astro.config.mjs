// The site is built and link-checked only; it is not hosted yet (ADR 0026).
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";

export default defineConfig({
  integrations: [
    // Stands in for the sitemap that Starlight adds, which needs the site's address
    // and warns without it. Remove it, and set `site`, when the site is hosted.
    { name: "@astrojs/sitemap", hooks: {} },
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
            { slug: "versioning" },
            { slug: "pagination" },
            { slug: "files" },
          ],
        },
        { label: "Examples", items: [{ slug: "samples" }, { slug: "petstore" }] },
        {
          label: "Reference",
          items: [
            { slug: "diagnostics" },
            { slug: "conformance" },
            { slug: "architecture", label: "Architecture" },
          ],
        },
        { label: "Releases", items: [{ autogenerate: { directory: "releases" } }] },
        {
          label: "Decision records",
          collapsed: true,
          items: [{ autogenerate: { directory: "decisions" } }],
        },
      ],
    }),
  ],
});
