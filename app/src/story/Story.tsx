import { chapters } from "@/content/chapters";
import { DWELL, tops, trackHeight } from "./track";

/**
 * The invisible scroll track behind the Journey: it gives the page its scroll
 * length, and each `.step` marks one chapter's dwell span (read by
 * useScrollCamera). Its id makes `/#salzburg` jump there, even without JS.
 */
export function Story() {
  return (
    <div className="track" style={{ height: `${trackHeight}vh` }} aria-hidden="true">
      {chapters.map((c, i) => (
        <div
          key={c.id}
          id={c.id}
          className="step"
          style={{ top: `${tops[i]}vh`, height: `${DWELL}vh` }}
        />
      ))}
    </div>
  );
}
