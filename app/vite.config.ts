import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import mdx from "@mdx-js/rollup";
import remarkFrontmatter from "remark-frontmatter";
import { fileURLToPath } from "node:url";
import { contentMeta } from "./build/content";
import { sitePages } from "./build/sitePages";

export default defineConfig({
  // GitHub Pages serves the site from /<repo>/; CI sets BASE_PATH. Locally it's "/".
  base: process.env.BASE_PATH ?? "/",
  plugins: [
    contentMeta(),
    // Frontmatter is parsed separately (contentMeta); MDX just skips over it
    { enforce: "pre", ...mdx({ remarkPlugins: [remarkFrontmatter] }) },
    react({ include: /\.(mdx|tsx?)$/ }),
    sitePages(process.env.SITE_URL),
    {
      // OneDrive briefly locks files while syncing them; the file watcher's EBUSY error
      // is unhandled by default and kills the dev server. Log it and carry on.
      name: "tolerate-locked-files",
      configureServer(server) {
        server.watcher.on("error", (err) =>
          server.config.logger.warn(`file watcher: ${String(err)}`),
        );
      },
    },
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: {
    // Pages are split by route (router.tsx), so MapLibre (~800 kB) only loads with the Journey
    chunkSizeWarningLimit: 1100,
  },
  test: { environment: "node", setupFiles: ["./src/test/setup.ts"] },
});
