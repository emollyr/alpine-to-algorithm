import { useState } from "react";
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from "react-router-dom";
import { navPages, pages, SITE_NAME } from "@/routes";
import { NavigationKey } from "./usePageMeta";

/** Top bar + page. On the Journey the bar floats over the full-screen map. */
export function SiteLayout() {
  const location = useLocation();
  const [initialKey] = useState(location.key);
  const [menuOpenAt, setMenuOpenAt] = useState<string | null>(null);
  // The phone menu closes on any navigation: it's only open for the page it was opened on
  const menuOpen = menuOpenAt === location.key;
  const isJourney = location.pathname === pages.journey.path;

  return (
    <div className={isJourney ? "site site--film" : "site"}>
      <a className="skip-link" href="#content">
        Skip to content
      </a>
      <header className="site-header">
        <Link to={pages.journey.path} className="site-name">
          {SITE_NAME}
        </Link>
        <button
          type="button"
          className="nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="site-nav"
          onClick={() => setMenuOpenAt(menuOpen ? null : location.key)}
        >
          Menu
        </button>
        <nav id="site-nav" aria-label="Main" data-open={menuOpen}>
          <ul>
            {navPages.map((p) => (
              <li key={p.path}>
                <NavLink to={p.path} end={p.path === pages.journey.path}>
                  {p.nav}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main id="content" tabIndex={-1}>
        <NavigationKey.Provider value={location.key === initialKey ? null : location.key}>
          <Outlet />
        </NavigationKey.Provider>
      </main>
      <ScrollRestoration />
    </div>
  );
}
