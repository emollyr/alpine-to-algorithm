import { lazy, Suspense, useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { chapters } from "@/content/chapters";
import { loadProjectBody, projects } from "@/content/collections";
import { Page } from "@/layout/Page";
import { formatDate } from "@/lib/dates";
import { pages } from "@/routes";
import NotFoundPage from "./NotFoundPage";

// Only pages with `hero: fog-map` load the map (and maplibre) chunk
const FogMap = lazy(() => import("@/map/FogMap").then((m) => ({ default: m.FogMap })));

/**
 * A link within the page to a collapsed <details> (e.g. a citation pointing at the
 * references) opens it first, so the browser scrolls to visible content. Not every
 * browser does this by itself.
 */
function openLinkedDetails(e: React.MouseEvent) {
  const link = (e.target as HTMLElement).closest('a[href^="#"]');
  const id = link?.getAttribute("href")?.slice(1);
  const target = id ? document.getElementById(id) : null;
  const details = target?.closest("details");
  if (!target || !details) return;
  e.preventDefault();
  details.open = true;
  target.scrollIntoView({ behavior: "smooth", block: "start" });
  history.replaceState(history.state, "", `#${id}`);
}

export default function ProjectPage() {
  const { slug = "" } = useParams();
  const project = projects.find((p) => p.slug === slug);
  // The compiled MDX body is its own chunk, loaded when the page opens
  const Body = useMemo(
    () => lazy(() => loadProjectBody(slug) ?? Promise.resolve({ default: () => null })),
    [slug],
  );

  if (!project) return <NotFoundPage />;
  const chapter = chapters.find((c) => c.id === project.chapter);

  return (
    <Page
      title={project.title}
      subtitle={project.subtitle}
      description={project.summary}
      hero={
        project.hero === "fog-map" && (
          <Suspense fallback={<div className="fog-map-hero-placeholder" />}>
            <FogMap variant="hero" title={project.title} subtitle={project.subtitle} />
          </Suspense>
        )
      }
      intro={
        <>
          <time dateTime={project.date}>{formatDate(project.date)}</time>
          {project.tags.length > 0 && ` · ${project.tags.join(", ")}`}
        </>
      }
    >
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- only listens for clicks on the links inside, which are keyboard-operable */}
      <div className="prose" onClick={openLinkedDetails}>
        <Suspense fallback={<p>Loading…</p>}>
          <Body />
        </Suspense>
      </div>
      <footer className="page-footer">
        {project.links.length > 0 && (
          <ul className="chips" aria-label="Links">
            {project.links.map((l) => (
              <li key={l.href}>
                <a href={l.href}>{l.label}</a>
              </li>
            ))}
          </ul>
        )}
        <p>
          {chapter && (
            <>
              <Link to={`${pages.journey.path}#${chapter.id}`}>
                On the journey: {chapter.place}
              </Link>
              {" · "}
            </>
          )}
          <Link to={pages.projects.path}>All projects</Link>
        </p>
      </footer>
    </Page>
  );
}
