import { chapters } from "@/content/chapters";
import { legLengths } from "@/lib/camera";

/**
 * Scroll geometry of the Journey, in vh. The whole page is one film the reader
 * scrubs through: a dwell (reading pause) at each stop, flights in between.
 */
export const LEAD_IN = 50; // so chapter 0's dwell starts with the viewport centre at the very top
export const DWELL = 70; // camera rests, chapter highlighted
const PER_LEG_UNIT = 45; // flight length per unit of legLengths()

/** Top of each chapter's dwell span: lead-in, then dwell + flight per earlier chapter */
export function stopTops(legs: number[]): number[] {
  return legs.reduce(
    (tops, leg) => [...tops, tops[tops.length - 1] + DWELL + leg * PER_LEG_UNIT],
    [LEAD_IN],
  );
}

export const tops = stopTops(legLengths(chapters.map((c) => c.camera)));
export const trackHeight = tops[tops.length - 1] + DWELL + LEAD_IN;

/**
 * Position 0-1 along the timeline bar for route position t (t = i at chapter
 * i). Stops sit where their dwell midpoints are in the scroll, so long flights
 * take up more of the bar, just as they take more scrolling.
 */
export function timelinePosition(t: number, stops: number[] = tops): number {
  const n = stops.length;
  if (n < 2) return 0;
  const tc = Math.min(Math.max(t, 0), n - 1);
  const i = Math.min(Math.floor(tc), n - 2);
  const y = stops[i] + (stops[i + 1] - stops[i]) * (tc - i);
  return (y - stops[0]) / (stops[n - 1] - stops[0]);
}

/** Inverse of timelinePosition: route position t for a point 0-1 along the bar. */
export function routePosition(p: number, stops: number[] = tops): number {
  const n = stops.length;
  if (n < 2) return 0;
  const y = stops[0] + (stops[n - 1] - stops[0]) * Math.min(Math.max(p, 0), 1);
  let i = 0;
  while (i < n - 2 && y > stops[i + 1]) i++;
  return i + (y - stops[i]) / (stops[i + 1] - stops[i]);
}

/** "2026-11-20" is within { start: "2026-10", end: "2027-07" } (ends are inclusive). */
function within({ start, end }: { start: string; end?: string }, today: string) {
  return (
    today.slice(0, start.length) >= start && (!end || today.slice(0, end.length) <= end)
  );
}

/**
 * Index of the chapter happening now: the first whose dates include today,
 * else the latest one that has started (or the first, if none has).
 */
export function nowChapter(
  list: { when: { start: string; end?: string } }[] = chapters,
  today = new Date().toISOString().slice(0, 10),
): number {
  const i = list.findIndex((c) => within(c.when, today));
  if (i >= 0) return i;
  const started = list.map((c) => c.when.start <= today).lastIndexOf(true);
  return Math.max(started, 0);
}

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Scroll so the camera ends up at route position t: the middle of a chapter's
 * dwell span for whole t, or that far through the flight in between. The
 * inverse of useScrollCamera's scroll -> t, measured from the same `.step`s.
 */
export function scrollToRoute(t: number, behavior: ScrollBehavior = "auto") {
  const spans = Array.from(document.querySelectorAll<HTMLElement>(".step"), (el) => {
    const r = el.getBoundingClientRect();
    return [r.top + window.scrollY, r.bottom + window.scrollY] as const;
  });
  if (spans.length === 0) return;
  const tc = Math.min(Math.max(t, 0), spans.length - 1);
  const i = Math.floor(tc);
  const f = tc - i;
  const y =
    f === 0
      ? (spans[i][0] + spans[i][1]) / 2
      : spans[i][1] + f * (spans[i + 1][0] - spans[i][1]);
  window.scrollTo({ top: y - window.innerHeight / 2, behavior });
}

/**
 * Glide to chapter `id` and put it in the URL (/#salzburg). Used to enhance
 * plain `<a href="#id">` links, which still jump natively without JS.
 */
export function scrollToChapter(id: string) {
  const i = chapters.findIndex((c) => c.id === id);
  if (i < 0) return;
  scrollToRoute(i, prefersReducedMotion() ? "auto" : "smooth");
  // Keep the router's history state; only the hash changes
  history.replaceState(history.state, "", `#${id}`);
}
