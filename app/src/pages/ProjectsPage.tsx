import { Link } from "react-router-dom";
import { projects } from "@/content/collections";
import { Page } from "@/layout/Page";
import { formatDate } from "@/lib/dates";
import { pages, projectPath } from "@/routes";

export default function ProjectsPage() {
  return (
    <Page {...pages.projects} intro={pages.projects.description}>
      <ul className="entry-list">
        {projects.map((p) => (
          <li key={p.slug} className="entry">
            <h2>
              <Link to={projectPath(p.slug)}>{p.title}</Link>
            </h2>
            <p className="entry-meta">
              <time dateTime={p.date}>{formatDate(p.date)}</time>
              {p.tags.length > 0 && ` · ${p.tags.join(", ")}`}
            </p>
            <p>{p.summary}</p>
          </li>
        ))}
      </ul>
    </Page>
  );
}
