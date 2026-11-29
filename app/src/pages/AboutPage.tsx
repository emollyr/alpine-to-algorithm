import type { ReactNode } from "react";
import portrait from "@/assets/about/molly.jpeg";
import { profile, type CvEntry } from "@/content/profile";
import { Page } from "@/layout/Page";
import { pages } from "@/routes";

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

/** Dates on the left, details on the right (stacks on phones) */
function Timeline({ entries }: { entries: CvEntry[] }) {
  return (
    <ol className="cv">
      {entries.map((e) => (
        <li key={`${e.when} ${e.title} ${e.org}`} className="cv-item">
          <p className="cv-when">{e.when}</p>
          <div>
            <h3>{e.title}</h3>
            <p className="cv-org">
              {e.org} · {e.place}
            </p>
            <ul>
              {e.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function AboutPage() {
  const { bio, linkedin, cvFile, experience, education, publications, awards, skills } =
    profile;
  return (
    <Page {...pages.about}>
      <div className="about-intro">
        <img
          className="about-photo"
          src={portrait}
          alt="Molly laughing beside a snow-covered spruce"
          width={1183}
          height={1479}
        />
        <div className="prose">
          {bio.map((para) => (
            <p key={para}>{para}</p>
          ))}
        </div>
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

      <Section id="experience" title="Experience">
        <Timeline entries={experience} />
      </Section>

      <Section id="education" title="Education">
        <Timeline entries={education} />
      </Section>

      {publications.length > 0 && (
        <Section id="publications" title="Publications">
          <ul className="entry-list">
            {publications.map((p) => (
              <li key={p.title} className="entry">
                <p>
                  {p.href ? <a href={p.href}>“{p.title}”</a> : `“${p.title}”`}{" "}
                  <cite>{p.venue}</cite> ({p.year})
                </p>
                <p className="entry-meta">{p.role}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section id="awards" title="Honours and awards">
        <ul className="awards">
          {awards.map((a) => (
            <li key={a.title}>
              <span>{a.title}</span> <span className="entry-meta">{a.year}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="skills" title="Skills">
        <dl className="skills">
          {skills.map((s) => (
            <div key={s.area}>
              <dt>{s.area}</dt>
              <dd>{s.items.join(" · ")}</dd>
            </div>
          ))}
          <div>
            <dt>Languages</dt>
            <dd>{profile.languages.join(" · ")}</dd>
          </div>
        </dl>
      </Section>
    </Page>
  );
}
