import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";

export default defineConfig({
    site: "https://crescent-os.webrizen.com",
    trailingSlash: "never",
    integrations: [sitemap()],
    // Everything stays in files, so the content security policy can forbid inline scripts.
    build: { format: "file", inlineStylesheets: "never" },
    vite: { build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 800 } },
});
