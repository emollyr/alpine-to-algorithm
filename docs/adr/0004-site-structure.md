# 0004: Site structure, content and hosting

Status: accepted

## Pages

The map film is the home page (`/`, "Journey"). Everything else is a normal reading page
under a top menu: Projects, Notes, Hikes, About, plus Tracks (location data, not built yet).
All paths, titles and descriptions live in one table, `app/src/routes.ts`.

The Journey no longer pops up cards at each stop. Every chapter's text sits in a side panel
that slides along with the film (current chapter highlighted, others dimmed but readable),
and a timeline along the bottom shows every stop with its dates. Both are plain `#chapter`
links, so they work as deep links (`/#salzburg`) and without JavaScript.

## Routing and hosting

- React Router in data mode, one lazily loaded chunk per page: MapLibre (~800 kB) only loads
  with the Journey.
- Hosted on GitHub Pages. After `vite build`, `app/build/sitePages.ts` writes one HTML file
  per route with its own title, description and Open Graph tags, plus `404.html`,
  `sitemap.xml` and `robots.txt`. Deep links therefore return 200 (not the 404 that the
  usual single-page-app fallback gives) and shared links get a proper preview. The body is
  still rendered in the browser; the map needs `window`, so full server rendering isn't
  worth it.
- `BASE_PATH` and `SITE_URL` are set by the deploy job. Locally the site runs at `/`.

## Content

- Projects (and later notes and hikes) are one `.mdx` file each under `app/src/content/<collection>/`.
  The file name is the URL slug.
- Frontmatter is validated with zod (`app/src/content/schema.ts`) at build time, so a typo
  fails the build. `import x from "./a.mdx?meta"` gives just the frontmatter. The compiled
  body is a separate chunk loaded with its page.
- Cross-links are written once: an entry names its Journey chapter (`chapter: salzburg`) and
  the chapter's link to it is derived. A test checks that every in-site link resolves.

## Privacy

No email address on the site; LinkedIn is the contact route. Photo EXIF (including GPS) is
stripped before photos are added. Location data is published only as
[ADR 0002](0002-gps-publication.md) allows: a fog-of-war map's explored area, built in
`pipeline/` and never as raw points.
