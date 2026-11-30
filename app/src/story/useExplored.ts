import { useEffect } from "react";
import { useStory } from "@/state/store";

const SCROLL_KEYS = new Set([
  "ArrowDown",
  "ArrowUp",
  "PageDown",
  "PageUp",
  "Home",
  "End",
  " ",
]);

/**
 * Sets `explored` in the store once the visitor moves the film themselves: a wheel or
 * touch scroll, a scroll key, or using the timeline or a chapter link. Listening for
 * intent rather than `scroll` events ignores the page's own opening jump to the chapter
 * happening now (useScrollCamera), whenever the map gets round to it.
 * Mount once, on the Journey.
 */
export function useExplored() {
  const setExplored = useStory((s) => s.setExplored);

  useEffect(() => {
    const done = () => {
      setExplored();
      stop();
    };
    const onKey = (e: KeyboardEvent) => {
      if (SCROLL_KEYS.has(e.key)) done();
    };
    const onPointer = (e: PointerEvent) => {
      if ((e.target as Element).closest?.(".timeline, .chapter-list")) done();
    };
    const stop = () => {
      window.removeEventListener("wheel", done);
      window.removeEventListener("touchmove", done);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
    window.addEventListener("wheel", done, { passive: true });
    window.addEventListener("touchmove", done, { passive: true });
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      stop();
      // Coming back to the Journey later is a fresh landing
      useStory.setState({ explored: false });
    };
  }, [setExplored]);
}
