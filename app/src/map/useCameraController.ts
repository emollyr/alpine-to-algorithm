import { useEffect, type RefObject } from "react";
import type { MapRef } from "react-map-gl/maplibre";
import { chapters } from "@/content/chapters";
import { useStory } from "@/state/store";
import { useReducedMotion } from "@/lib/useReducedMotion";

/** Moves the camera to the active chapter's preset whenever it changes. */
export function useCameraController(mapRef: RefObject<MapRef>) {
  const activeIndex = useStory((s) => s.activeIndex);
  const reduced = useReducedMotion();

  useEffect(() => {
    const map = mapRef.current;
    const cam = chapters[activeIndex]?.camera;
    if (!map || !cam) return;
    const target = {
      center: cam.center,
      zoom: cam.zoom,
      pitch: cam.pitch,
      bearing: cam.bearing,
    };
    if (reduced) map.jumpTo(target);
    else map.flyTo({ ...target, duration: cam.duration ?? 3500 });
  }, [activeIndex, reduced, mapRef]);
}
