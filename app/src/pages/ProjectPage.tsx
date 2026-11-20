import { lazy, Suspense, useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { chapters } from "@/content/chapters";
import { loadProjectBody, projects } from "@/content/collections";
import { Page } from "@/layout/Page";
import { formatDate } from "@/lib/dates";
import { pages } from "@/routes";
import NotFoundPage from "./NotFoundPage";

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
      description={project.summary}
      intro={
        <>
          <time dateTime={project.date}>{formatDate(project.date)}</time>
          {project.tags.length > 0 && ` · ${project.tags.join(", ")}`}
        </>
      }
    >
      <div className="prose">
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
