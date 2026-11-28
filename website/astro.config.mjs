// The site is built and link-checked only; it is not hosted yet (ADR 0026).
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";

export default defineConfig({
  integrations: [
    starlight({
      title: "Sheridan.Typespec.Aspnet",
      description: "A TypeSpec emitter for ASP.NET Core servers in C#.",
      plugins: [starlightLinksValidator()],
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
        { label: "Getting started", items: [{ slug: "quick-start" }, { slug: "options" }] },
        {
          label: "Guides",
          items: [{ slug: "models" }, { slug: "service-layer" }, { slug: "authorization" }],
        },
        {
          label: "Reference",
          items: [{ slug: "diagnostics" }, { slug: "architecture", label: "Architecture" }],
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
