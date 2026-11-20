import fs from "node:fs";
import path from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
import { documentTitle, pages, projectPath } from "../src/routes";
import { readCollection } from "./content";

interface HeadMeta {
  path: string;
  title: string;
  description: string;
  noindex?: boolean;
}

const escape = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Directory-style URL (GitHub Pages serves /about/ from about/index.html). */
const pageUrl = (siteUrl: string, p: string) =>
  new URL(p === "/" ? "" : `${p.slice(1)}/`, siteUrl).href;

export function renderHead(template: string, meta: HeadMeta, siteUrl?: string): string {
  const title = escape(documentTitle(meta.title));
  const description = escape(meta.description);
  const tags = [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ];
  if (siteUrl) {
    const url = pageUrl(siteUrl, meta.path);
    tags.push(
      `<link rel="canonical" href="${url}" />`,
      `<meta property="og:url" content="${url}" />`,
      `<meta property="og:image" content="${new URL("og-image.png", siteUrl).href}" />`,
    );
  }
  if (meta.noindex) tags.push(`<meta name="robots" content="noindex" />`);

  return template
    .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
      `<meta name="description" content="${description}" />`,
    )
    .replace(/\s*<\/head>/, `\n    ${tags.join("\n    ")}\n  </head>`);
}

function write(file: string, content: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

/**
 * After `vite build`: one HTML file per route, each with its own title,
 * description and share-preview tags, so deep links return 200 on GitHub Pages
 * and LinkedIn etc. show a proper preview. The page body is still rendered by
 * the SPA. Also writes 404.html, sitemap.xml and robots.txt.
 *
 * `siteUrl` (e.g. https://user.github.io/repo/) enables the absolute URLs that
 * canonical links, og:image and the sitemap need; without it they're skipped.
 */
export function sitePages(siteUrl?: string): Plugin {
  let config: ResolvedConfig;
  return {
    name: "site-pages",
    apply: "build",
    configResolved(c) {
      config = c;
    },
    closeBundle() {
      const outDir = path.resolve(config.root, config.build.outDir);
      const template = fs.readFileSync(path.join(outDir, "index.html"), "utf8");
      const routes: HeadMeta[] = [
        ...Object.values(pages),
        ...readCollection(config.root, "projects").map((p) => ({
          path: projectPath(p.slug),
          title: p.title,
          description: p.summary,
        })),
      ];

      for (const r of routes) {
        write(path.join(outDir, r.path, "index.html"), renderHead(template, r, siteUrl));
      }
      write(
        path.join(outDir, "404.html"),
        renderHead(
          template,
          {
            path: "/404",
            title: "Page not found",
            description: "This page doesn't exist.",
            noindex: true,
          },
          undefined,
        ),
      );

      const robots = ["User-agent: *", "Allow: /"];
      if (siteUrl) {
        const urls = routes.map(
          (r) => `  <url><loc>${pageUrl(siteUrl, r.path)}</loc></url>`,
        );
        write(
          path.join(outDir, "sitemap.xml"),
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`,
        );
        robots.push(`Sitemap: ${new URL("sitemap.xml", siteUrl).href}`);
      }
      write(path.join(outDir, "robots.txt"), `${robots.join("\n")}\n`);
    },
  };
}
