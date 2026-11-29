import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import { chapters } from "@/content/chapters";
import { formatRange, formatYears } from "@/lib/dates";
import { useStory } from "@/state/store";
import { ChapterLink } from "./ChapterLink";
import { routePosition, scrollToChapter, scrollToRoute, timelinePosition } from "./track";

const at = (i: number) => ({ "--at": timelinePosition(i) }) as CSSProperties;
const shortPlace = (i: number) => chapters[i].place.split(",")[0];
const percent = (t: number) => Math.round(timelinePosition(t) * 100);
/** Drag this close (in t) to a stop and it lands exactly on it */
const SNAP = 0.06;
/** Pointer movement (px) before a press on a place name counts as a drag */
const DRAG_THRESHOLD = 4;

/**
 * The bar along the bottom of the Journey: one stop per chapter, spaced like
 * the scroll, and a marker that moves with the film. Drag anywhere along it
 * to scrub the film; click the bar to jump; place names are links to their
 * chapter. The rail is also a keyboard slider (arrows step between chapters).
 */
export function Timeline() {
  const current = useStory((s) => Math.round(s.progress));
  const barRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = barRef.current;
    const rail = railRef.current;
    if (!bar || !rail) return;

    const paint = (t: number) => {
      bar.style.setProperty("--pos", String(timelinePosition(t)));
      rail.setAttribute("aria-valuenow", String(percent(t)));
      rail.setAttribute("aria-valuetext", shortPlace(Math.round(t)));
    };

    // Scrubbing: pointer x -> route position -> scroll (the camera eases after it)
    const scrubTo = (clientX: number) => {
      const r = rail.getBoundingClientRect();
      const t = routePosition((clientX - r.left) / r.width);
      scrollToRoute(Math.abs(t - Math.round(t)) < SNAP ? Math.round(t) : t);
    };
    let press: { id: number; x: number; onLink: boolean; dragging: boolean } | null =
      null;
    let swallowClick = false;

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const onLink = !!(e.target as HTMLElement).closest("a");
      press = { id: e.pointerId, x: e.clientX, onLink, dragging: !onLink };
      if (!onLink) {
        // Pressing the bar itself jumps straight there and starts a drag
        bar.setPointerCapture(e.pointerId);
        scrubTo(e.clientX);
        e.preventDefault();
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.id) return;
      if (!press.dragging && Math.abs(e.clientX - press.x) > DRAG_THRESHOLD) {
        press.dragging = true;
        bar.setPointerCapture(e.pointerId);
      }
      if (press.dragging) scrubTo(e.clientX);
    };
    const onUp = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.id) return;
      // A drag that started on a place name mustn't also follow the link
      swallowClick = press.onLink && press.dragging;
      press = null;
    };
    const onClick = (e: MouseEvent) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.preventDefault();
      e.stopPropagation();
    };

    paint(useStory.getState().progress);
    bar.addEventListener("pointerdown", onDown);
    bar.addEventListener("pointermove", onMove);
    bar.addEventListener("pointerup", onUp);
    bar.addEventListener("pointercancel", onUp);
    bar.addEventListener("click", onClick, true);
    const unsubscribe = useStory.subscribe((s, prev) => {
      if (s.progress !== prev.progress) paint(s.progress);
    });
    return () => {
      unsubscribe();
      bar.removeEventListener("pointerdown", onDown);
      bar.removeEventListener("pointermove", onMove);
      bar.removeEventListener("pointerup", onUp);
      bar.removeEventListener("pointercancel", onUp);
      bar.removeEventListener("click", onClick, true);
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = chapters.length - 1;
    const target = {
      ArrowRight: current + 1,
      ArrowUp: current + 1,
      PageDown: current + 1,
      ArrowLeft: current - 1,
      ArrowDown: current - 1,
      PageUp: current - 1,
      Home: 0,
      End: last,
    }[e.key];
    if (target === undefined) return;
    e.preventDefault();
    scrollToChapter(chapters[Math.min(Math.max(target, 0), last)].id);
  };

  return (
    <nav className="timeline" aria-label="Journey timeline">
      <div ref={barRef} className="timeline-bar">
        <div
          ref={railRef}
          className="timeline-rail"
          role="slider"
          tabIndex={0}
          aria-label="Position in the journey"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent(current)}
          aria-valuetext={shortPlace(current)}
          onKeyDown={onKeyDown}
        >
          <div className="timeline-fill" />
          {chapters.map((c, i) => (
            <span
              key={c.id}
              className="timeline-dot"
              data-reached={i <= current}
              style={at(i)}
            />
          ))}
          <div className="timeline-marker" />
        </div>
        <ol>
          {chapters.map((c, i) => (
            <li
              key={c.id}
              style={at(i)}
              // Same place as the stop before: its name is shown once, over the first
              data-continues={i > 0 && shortPlace(i) === shortPlace(i - 1) ? "" : undefined}
            >
              <ChapterLink
                chapterId={c.id}
                aria-current={i === current ? "step" : undefined}
                draggable={false}
              >
                <span className="timeline-place">{shortPlace(i)}</span>
                <span className="timeline-when">
                  <span className="timeline-when-full">{formatRange(c.when)}</span>
                  {/* Shown instead when the bar is narrower than full width */}
                  <span className="timeline-when-short" aria-hidden="true">
                    {formatYears(c.when)}
                  </span>
                </span>
              </ChapterLink>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
}
