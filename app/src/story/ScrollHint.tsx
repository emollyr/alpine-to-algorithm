import { useEffect, useState } from "react";
import { useStory } from "@/state/store";

const SEEN = "journey-hint-seen";

function seenBefore() {
  try {
    return localStorage.getItem(SEEN) === "1";
  } catch {
    return false;
  }
}

/**
 * A first-visit cue that the map is a film you scroll through. It fades once the
 * visitor moves the film, and isn't shown again in this browser. Decorative: the
 * timeline already describes the page to screen readers.
 */
export function ScrollHint() {
  const explored = useStory((s) => s.explored);
  const [show] = useState(() => !seenBefore());

  useEffect(() => {
    if (!explored) return;
    try {
      localStorage.setItem(SEEN, "1");
    } catch {
      // Storage blocked: the hint just shows again next time
    }
  }, [explored]);

  if (!show) return null;
  return (
    <p className="scroll-hint" aria-hidden="true" data-gone={explored || undefined}>
      <span className="scroll-hint-arrow">↓</span> Scroll to travel through the journey
    </p>
  );
}
