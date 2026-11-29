import { z } from "zod";

/**
 * Frontmatter schemas for the Markdown (MDX) collections. Validated at build
 * time (build/content.ts), so a typo in a file fails `npm run build` instead
 * of breaking a page. The app only imports the inferred types.
 */
const isoDate = z.iso.date(); // YYYY-MM-DD

export const projectSchema = z.strictObject({
  title: z.string().min(1),
  /** Shown under the title on the page (and on its hero), not in lists or links */
  subtitle: z.string().min(1).optional(),
  /** Shorter label for the link on the Journey chapter; defaults to the title */
  navTitle: z.string().min(1).optional(),
  date: isoDate,
  summary: z.string().min(1),
  tags: z.array(z.string()).default([]),
  /** Journey chapter id this belongs to; adds a link on that chapter */
  chapter: z.string().optional(),
  /** Place id (content/places.ts) highlighted on the map when its Journey link is hovered */
  place: z.string().optional(),
  /** A full-screen piece shown above the page's text, e.g. the fog-of-war map */
  hero: z.enum(["fog-map"]).optional(),
  /** External links, e.g. the original slides */
  links: z.array(z.strictObject({ label: z.string(), href: z.url() })).default([]),
});

/** What a collection entry looks like in the app: frontmatter + its slug (file name) */
export type Entry<T> = T & { slug: string };
export type Project = Entry<z.output<typeof projectSchema>>;
