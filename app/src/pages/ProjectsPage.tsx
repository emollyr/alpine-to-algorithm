import { Link } from "react-router-dom";
import { projects } from "@/content/collections";
import { Page } from "@/layout/Page";
import { formatDate } from "@/lib/dates";
import { pages, projectPath } from "@/routes";

/**
 * Optional list thumbnails: assets/thumbnails/<project slug>.<ext>, 4:3. A project
 * without one is listed as text only.
 */
const thumbnails = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>("../assets/thumbnails/*.{webp,jpg,png,svg}", {
      eager: true,
      import: "default",
    }),
  ).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ""), url]),
);

export default function ProjectsPage() {
  return (
    <Page {...pages.projects} intro={pages.projects.description}>
      <ul className="entry-list">
        {projects.map((p) => {
          const thumb = thumbnails[p.slug];
          return (
            <li key={p.slug} className="entry" data-thumb={thumb ? "" : undefined}>
              <div>
                <h2>
                  <Link to={projectPath(p.slug)}>{p.title}</Link>
                </h2>
                <p className="entry-meta">
                  <time dateTime={p.date}>{formatDate(p.date)}</time>
                  {p.tags.length > 0 && ` · ${p.tags.join(", ")}`}
                </p>
                <p>{p.summary}</p>
              </div>
              {thumb && (
                // Decorative: the title link beside it is the same link for keyboards and screen readers
                <Link
                  to={projectPath(p.slug)}
                  className="entry-thumb"
                  tabIndex={-1}
                  aria-hidden="true"
                >
                  <img src={thumb} alt="" width={480} height={360} loading="lazy" />
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </Page>
  );
}
