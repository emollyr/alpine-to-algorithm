import { profile } from "@/content/profile";
import { Page } from "@/layout/Page";
import { pages } from "@/routes";

export default function AboutPage() {
  const { bio, linkedin, cvFile, cv, publications } = profile;
  return (
    <Page {...pages.about}>
      <div className="prose">
        {bio.map((para) => (
          <p key={para}>{para}</p>
        ))}
      </div>

      {(linkedin || cvFile) && (
        <ul className="chips" aria-label="Links">
          {linkedin && (
            <li>
              <a href={linkedin} rel="me">
                LinkedIn
              </a>
            </li>
          )}
          {cvFile && (
            <li>
              <a href={`${import.meta.env.BASE_URL}${cvFile}`} download>
                CV (PDF)
              </a>
            </li>
          )}
        </ul>
      )}

      <section aria-labelledby="cv-heading">
        <h2 id="cv-heading">CV</h2>
        <dl className="cv">
          {cv.map((item) => (
            <div key={item.what} className="cv-item">
              <dt>{item.when}</dt>
              <dd>
                <strong>{item.what}</strong>
                <br />
                {item.where}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {publications.length > 0 && (
        <section aria-labelledby="pubs-heading">
          <h2 id="pubs-heading">Publications</h2>
          <ol className="entry-list">
            {publications.map((p) => (
              <li key={p.citation} className="entry">
                <p>{p.href ? <a href={p.href}>{p.citation}</a> : p.citation}</p>
                <p className="entry-meta">My part: {p.role}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </Page>
  );
}
