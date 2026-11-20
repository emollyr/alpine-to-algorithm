import { chapters } from "@/content/chapters";
import { cardOpacity, legLengths } from "@/lib/camera";
import { useStory } from "@/state/store";
import { ChapterCard } from "./ChapterCard";

/** Scroll lengths, in vh. The whole page is one film the reader scrubs through. */
const LEAD_IN = 50; // so chapter 0's dwell starts with the viewport centre at the very top
const DWELL = 70; // reading pause at each stop: camera rests, card fully shown
const PER_LEG_UNIT = 45; // flight length per unit of legLengths()

// Top of each chapter's dwell span: lead-in, then dwell + flight per earlier chapter
const legs = legLengths(chapters.map((c) => c.camera));
const stopTops = legs.reduce(
  (tops, leg) => [...tops, tops[tops.length - 1] + DWELL + leg * PER_LEG_UNIT],
  [LEAD_IN],
);
const trackHeight = stopTops[stopTops.length - 1] + DWELL + LEAD_IN;

/**
 * The map is pinned full-screen behind this. The tall, invisible track gives
 * the page its scroll length; each `.step` marks one chapter's dwell span
 * (read by useScrollCamera). Cards sit in a fixed layer and fade in when the
 * camera arrives at their stop.
 */
export function Story() {
  return (
    <main className="story">
      <div className="track" style={{ height: `${trackHeight}vh` }} aria-hidden="true">
        {chapters.map((c, i) => (
          <div
            key={c.id}
            id={c.id}
            className="step"
            style={{ top: `${stopTops[i]}vh`, height: `${DWELL}vh` }}
          />
        ))}
      </div>
      <Cards />
    </main>
  );
}

function Cards() {
  const progress = useStory((s) => s.progress);
  return (
    <div className="cards">
      {chapters.map((c, i) => {
        const o = cardOpacity(progress, i);
        return (
          <section
            key={c.id}
            className={`card-slot${i % 2 ? " card-slot--right" : ""}`}
            aria-label={c.title}
            aria-hidden={o < 0.5}
            style={{
              opacity: o,
              transform: `translateY(${(1 - o) * 24}px)`,
              visibility: o === 0 ? "hidden" : "visible",
            }}
          >
            <ChapterCard chapter={c} />
          </section>
        );
      })}
    </div>
  );
}
