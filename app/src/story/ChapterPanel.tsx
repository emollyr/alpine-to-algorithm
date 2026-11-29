import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { chapters } from "@/content/chapters";
import { linksForChapter } from "@/content/collections";
import { formatRange } from "@/lib/dates";
import { useStory } from "@/state/store";
import { ChapterLink } from "./ChapterLink";
import { scrollToChapter } from "./track";

const DESKTOP = "(min-width: 641px)"; // matches the phone breakpoint in global.css
const DIMMED = 0.35;

/**
 * Every chapter's text, always on screen. On desktop it's a column beside the
 * map that slides along with the film: the current chapter sits in the middle
 * at full strength, the others stay readable but dimmed. On phones it's a
 * bottom sheet with the current chapter, expandable to its full text.
 *
 * Positions are written straight to CSS variables from a store subscription,
 * so scrolling never re-renders React; only `current` (an integer) does.
 */
export function ChapterPanel() {
  const current = useStory((s) => Math.round(s.progress));
  const setPanelInset = useStory((s) => s.setPanelInset);
  const setActivePlace = useStory((s) => s.setActivePlace);
  const [expanded, setExpanded] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const panel = panelRef.current;
    const list = listRef.current;
    if (!panel || !list) return;
    const items = Array.from(list.children) as HTMLElement[];
    const desktop = window.matchMedia(DESKTOP);
    let centres: number[] = [];

    const paint = (t: number) => {
      if (centres.length === 0) return;
      const i = Math.min(Math.max(Math.floor(t), 0), centres.length - 1);
      const next = centres[Math.min(i + 1, centres.length - 1)];
      const y = centres[i] + (next - centres[i]) * Math.min(Math.max(t - i, 0), 1);
      list.style.setProperty("--shift", `${panel.clientHeight / 2 - y}px`);
      items.forEach((el, j) =>
        el.style.setProperty("--o", String(Math.max(DIMMED, 1 - Math.abs(t - j)))),
      );
    };

    const measure = () => {
      centres = items.map((el) => el.offsetTop + el.offsetHeight / 2);
      setPanelInset(
        desktop.matches ? Math.round(panel.getBoundingClientRect().right) : 0,
      );
      paint(useStory.getState().progress);
    };

    // Tabbing into a dimmed chapter's links brings the film to that chapter
    const onFocusIn = (e: FocusEvent) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>("[data-chapter]");
      const i = Number(item?.dataset.chapter);
      if (item && i !== Math.round(useStory.getState().progress)) {
        scrollToChapter(chapters[i].id);
      }
    };

    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(panel);
    resize.observe(list);
    desktop.addEventListener("change", measure);
    list.addEventListener("focusin", onFocusIn);
    const unsubscribe = useStory.subscribe((s, prev) => {
      if (s.progress !== prev.progress) paint(s.progress);
    });
    return () => {
      unsubscribe();
      resize.disconnect();
      desktop.removeEventListener("change", measure);
      list.removeEventListener("focusin", onFocusIn);
      setPanelInset(0);
    };
  }, [setPanelInset]);

  // Clicking a project link leaves the page with the pointer still on it: clear the highlight
  useEffect(() => () => setActivePlace(null), [setActivePlace]);

  return (
    <aside
      ref={panelRef}
      id="chapter-panel"
      className="chapter-panel"
      aria-label="Chapters"
      data-expanded={expanded}
    >
      <button
        type="button"
        className="chapter-panel-toggle"
        aria-expanded={expanded}
        aria-controls="chapter-panel"
        onClick={() => setExpanded((x) => !x)}
      >
        {expanded ? "Less" : "More"}
      </button>
      <ol ref={listRef} className="chapter-list">
        {chapters.map((c, i) => {
          const links = linksForChapter(c.id);
          return (
            <li
              key={c.id}
              className="chapter"
              data-chapter={i}
              aria-current={i === current ? "step" : undefined}
            >
              <article aria-labelledby={`${c.id}-title`}>
                <p className="chapter-meta">
                  {c.place} · {formatRange(c.when)}
                </p>
                <h2 id={`${c.id}-title`}>
                  <ChapterLink chapterId={c.id}>{c.title}</ChapterLink>
                </h2>
                {c.subtitle && <p className="chapter-subtitle">{c.subtitle}</p>}
                <p className="chapter-body">{c.body}</p>
                {links.length > 0 && (
                  <ul className="chips" aria-label="Related">
                    {links.map((l) => {
                      // Hovering or focusing a linked project highlights its place on the map
                      const place = l.place;
                      const show = place ? () => setActivePlace(place) : undefined;
                      const hide = place ? () => setActivePlace(null) : undefined;
                      return (
                        <li key={l.to}>
                          <Link
                            to={l.to}
                            onMouseEnter={show}
                            onMouseLeave={hide}
                            onFocus={show}
                            onBlur={hide}
                          >
                            {l.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </article>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
