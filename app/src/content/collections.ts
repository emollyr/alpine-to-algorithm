import type { ComponentType } from "react";
import { pages, projectPath } from "@/routes";
import { chapters } from "./chapters";
import type { Project } from "./schema";
import type { Link } from "./types";

/**
 * Content collections: one .mdx file per entry. Frontmatter is validated at
 * build time (build/content.ts) and imported here as plain data via `?meta`;
 * the compiled body is a separate, lazily loaded chunk per entry.
 */
const byDateDesc = <T extends { date: string }>(a: T, b: T) =>
  b.date.localeCompare(a.date);

export const projects: Project[] = Object.values(
  import.meta.glob<Project>("./projects/*.mdx", {
    eager: true,
    query: "?meta",
    import: "default",
  }),
).sort(byDateDesc);

const projectBodies = import.meta.glob<{ default: ComponentType }>("./projects/*.mdx");

export const loadProjectBody = (slug: string) =>
  projectBodies[`./projects/${slug}.mdx`]?.();

/**
 * Links shown on a Journey chapter: the chapter's own `links` plus every
 * entry that names the chapter in its frontmatter. Entries only declare
 * `chapter:`, so each link is written exactly once.
 */
export function linksForChapter(id: string): Link[] {
  const own = chapters.find((c) => c.id === id)?.links ?? [];
  const fromProjects = projects
    .filter((p) => p.chapter === id)
    .map((p) => ({
      label: p.navTitle ?? p.title,
      to: projectPath(p.slug),
      place: p.place,
    }));
  return [...own, ...fromProjects];
}

/** Every in-site path a link may point to (used by tests to catch broken links). */
export const knownPaths = new Set<string>([
  ...Object.values(pages).map((p) => p.path),
  ...projects.map((p) => projectPath(p.slug)),
]);
