import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { MapRef } from "react-map-gl/maplibre";
import { chapters } from "@/content/chapters";
import { cameraAt } from "@/lib/camera";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { useStory } from "@/state/store";
import { nowChapter, scrollToRoute } from "@/story/track";

const EASE = 0.12; // fraction of the remaining distance covered per frame

/**
 * Scroll position -> camera, like scrubbing a film. Each chapter has a `.step`
 * marker spanning its dwell (reading) stretch of the scroll track. While the
 * middle of the viewport is inside chapter i's span, t = i and the camera rests;
 * between spans t runs from i to i + 1 and the camera flies with cameraAt(t).
 * The eased t is published as `progress` for the chapter panel and timeline.
 * Returns a function to call once the map has loaded so it snaps into place.
 */
export function useScrollCamera(mapRef: RefObject<MapRef>) {
  const reduced = useReducedMotion();
  const setProgress = useStory((s) => s.setProgress);
  const snapRef = useRef<() => void>(() => {});

  useEffect(() => {
    const cams = chapters.map((c) => c.camera);
    let spans: [top: number, bottom: number][] = [];
    let target = 0;
    let current = 0;
    let raf = 0;

    const measure = () => {
      spans = Array.from(document.querySelectorAll<HTMLElement>(".step"), (el) => {
        const r = el.getBoundingClientRect();
        return [r.top + window.scrollY, r.bottom + window.scrollY];
      });
    };

    const computeTarget = () => {
      const y = window.scrollY + window.innerHeight / 2;
      for (let i = 0; i < spans.length; i++) {
        const [top, bottom] = spans[i];
        if (y > bottom) continue;
        if (y >= top || i === 0) return i; // resting on chapter i
        const prevBottom = spans[i - 1][1];
        return i - 1 + (y - prevBottom) / Math.max(top - prevBottom, 1); // flying i-1 -> i
      }
      return Math.max(spans.length - 1, 0);
    };

    // With reduced motion the camera jumps between stops instead of flying
    const goal = () => (reduced ? Math.round(target) : target);

    const apply = () => {
      setProgress(current);
      const cam = cameraAt(current, cams);
      mapRef.current?.jumpTo({
        center: cam.center,
        zoom: cam.zoom,
        pitch: 0,
        bearing: 0,
        // Centre places in the part of the map the chapter panel doesn't cover
        padding: { left: useStory.getState().panelInset, top: 0, right: 0, bottom: 0 },
      });
    };

    const tick = () => {
      raf = 0;
      const diff = goal() - current;
      current = reduced || Math.abs(diff) < 1e-3 ? goal() : current + diff * EASE;
      apply();
      if (current !== goal()) raf = requestAnimationFrame(tick);
    };

    const onScroll = () => {
      target = computeTarget();
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const onResize = () => {
      measure();
      onScroll();
    };

    /** Jump straight to wherever the scroll position says, no easing. */
    const snap = () => {
      measure();
      target = computeTarget();
      current = goal();
      apply();
    };

    snapRef.current = snap;
    // A fresh visit (no #chapter, nothing restored) opens on the chapter
    // happening now rather than at the very beginning
    if (!window.location.hash && window.scrollY === 0) scrollToRoute(nowChapter());
    snap();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    const unsubscribe = useStory.subscribe((s, prev) => {
      if (s.panelInset !== prev.panelInset) apply();
    });
    return () => {
      unsubscribe();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [mapRef, reduced, setProgress]);

  return useCallback(() => snapRef.current(), []);
}
