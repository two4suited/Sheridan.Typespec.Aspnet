// The site is built and link-checked only; it is not hosted yet (ADR 0026).
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";

export default defineConfig({
  integrations: [
    starlight({
      title: "typespec-aspnet",
      description: "A TypeSpec emitter for ASP.NET Core servers in C#.",
      plugins: [starlightLinksValidator()],
      sidebar: [
        { label: "Quick start", slug: "quick-start" },
        { label: "Options", slug: "options" },
        { label: "Service layer", slug: "service-layer" },
        { label: "Authorization", slug: "authorization" },
        { label: "Architecture", slug: "architecture" },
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
