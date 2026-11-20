import type { ComponentType } from "react";
import {
  isRouteErrorResponse,
  Link,
  useRouteError,
  type RouteObject,
} from "react-router-dom";
import { SiteLayout } from "@/layout/SiteLayout";
import { pages } from "@/routes";

/** Each page is its own chunk: MapLibre only loads with the Journey, MDX bodies with their page. */
const page = (load: () => Promise<ComponentType>) => async () => ({
  Component: await load(),
});
const child = (path: string) => path.replace(/^\//, ""); // child routes are relative

export const routes: RouteObject[] = [
  {
    path: pages.journey.path,
    Component: SiteLayout,
    ErrorBoundary: RouteError,
    HydrateFallback: () => null, // dark page background while the first chunk loads
    children: [
      {
        index: true,
        lazy: page(() => import("@/pages/JourneyPage").then((m) => m.default)),
      },
      {
        path: child(pages.projects.path),
        lazy: page(() => import("@/pages/ProjectsPage").then((m) => m.default)),
      },
      {
        path: `${child(pages.projects.path)}/:slug`,
        lazy: page(() => import("@/pages/ProjectPage").then((m) => m.default)),
      },
      {
        path: child(pages.notes.path),
        lazy: page(() => import("@/pages/ComingSoonPages").then((m) => m.NotesPage)),
      },
      {
        path: child(pages.hikes.path),
        lazy: page(() => import("@/pages/ComingSoonPages").then((m) => m.HikesPage)),
      },
      {
        path: child(pages.tracks.path),
        lazy: page(() => import("@/pages/ComingSoonPages").then((m) => m.TracksPage)),
      },
      {
        path: child(pages.about.path),
        lazy: page(() => import("@/pages/AboutPage").then((m) => m.default)),
      },
      {
        path: "*",
        lazy: page(() => import("@/pages/NotFoundPage").then((m) => m.default)),
      },
    ],
  },
];

/** Last resort if a page throws or its chunk fails to load (e.g. after a deploy). */
function RouteError() {
  const error = useRouteError();
  console.error(error);
  return (
    <div className="page">
      <h1>{isRouteErrorResponse(error) ? error.statusText : "Something went wrong"}</h1>
      <p>
        Try reloading the page, or{" "}
        <Link to={pages.journey.path}>go back to the journey</Link>.
      </p>
    </div>
  );
}
