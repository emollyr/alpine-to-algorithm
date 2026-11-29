import { useEffect, type RefObject } from "react";

/**
 * While `ref`'s element (a full-screen hero map) is under the site bar, mark the site with
 * `data-bar="map"` so the bar takes the Journey's look (a clear fade over the map). Once
 * it has scrolled up past the bar, the attribute goes and the bar is back to its
 * reading-page style, which fades text out under it.
 */
export function useBarOverMap(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const el = ref.current;
    const site = el?.closest<HTMLElement>(".site");
    const header = site?.querySelector<HTMLElement>(".site-header");
    if (!enabled || !el || !site || !header) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      if (el.getBoundingClientRect().bottom > header.offsetHeight) site.dataset.bar = "map";
      else delete site.dataset.bar;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      delete site.dataset.bar;
    };
  }, [ref, enabled]);
}
