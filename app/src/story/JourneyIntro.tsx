import { Link } from "react-router-dom";
import avatar from "@/assets/about/molly-avatar.webp";
import { profile } from "@/content/profile";
import { pages } from "@/routes";

/**
 * Who I am, at a glance: pinned at the top of the Journey's sidebar so it's there
 * whichever chapter the page opens on. My name is in the site bar right above it.
 */
export function JourneyIntro() {
  return (
    <section className="journey-intro" aria-label="About me">
      {/* Decorative: the site bar above names who this is */}
      <img className="journey-intro-photo" src={avatar} alt="" width={256} height={256} />
      <div>
        <p className="journey-intro-pitch">{profile.intro.pitch}</p>
        <ul className="chips journey-intro-links" aria-label="More about me">
          <li>
            <Link to={pages.about.path}>About me</Link>
          </li>
          <li>
            <Link to={pages.projects.path}>Projects</Link>
          </li>
          {profile.linkedin && (
            <li>
              <a href={profile.linkedin} rel="me">
                LinkedIn
              </a>
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}
