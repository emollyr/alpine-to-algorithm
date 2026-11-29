/**
 * Every top-level page: its path, menu label and <head> metadata. Shared by the
 * router, the menu, usePageMeta and the build step that writes one HTML file per
 * route (build/sitePages.ts), so keep this file free of browser and React imports.
 */
export interface PageMeta {
  path: string;
  title: string;
  description: string;
  /** Label in the top menu; pages without one aren't listed there */
  nav?: string;
}

export const SITE_NAME = "Molly Ryan";

export const pages = {
  journey: {
    path: "/",
    title: SITE_NAME,
    nav: "Journey",
    description:
      "From Cape Town to Salzburg to Brittany: an interactive map journey through the Copernicus Master in Digital Earth.",
  },
  projects: {
    path: "/projects",
    title: "Projects",
    nav: "Projects",
    description: "Earth observation and geodata science projects.",
  },
  about: {
    path: "/about",
    title: "About",
    nav: "About",
    description: "About me: CV, publications and contact.",
  },
} as const satisfies Record<string, PageMeta>;

export const navPages: PageMeta[] = Object.values(pages).filter((p) => "nav" in p);

/** Browser tab / share title: "Projects · Molly Ryan" */
export const documentTitle = (title: string) =>
  title === SITE_NAME ? SITE_NAME : `${title} · ${SITE_NAME}`;

export const projectPath = (slug: string) => `${pages.projects.path}/${slug}`;
