import { Marker } from "react-map-gl/maplibre";
import { chapters } from "@/content/chapters";
import { places } from "@/content/places";
import { useStory } from "@/state/store";

/** How close (in route position) the film must be to a stop for its place to be named */
const AT_STOP = 0.1;

/**
 * A dot for each place (content/places.ts). Its name shows when the dot is
 * hovered, when a linked project is hovered or focused in the chapter panel
 * (`activePlace` in the store), or while the film rests on the chapter it
 * belongs to (`marker` in content/chapters.ts). Decoration like the rest of
 * the map: the chapter panel carries the content, so screen readers skip it.
 */
export function PlaceMarkers() {
  const hovered = useStory((s) => s.activePlace);
  const atStop = useStory((s) => {
    const i = Math.round(s.progress);
    return Math.abs(s.progress - i) < AT_STOP ? (chapters[i]?.marker ?? null) : null;
  });
  // A hovered project's place takes over from the chapter's own
  const active = hovered ?? atStop;
  return (
    <>
      {places.map((p) => (
        <Marker
          key={p.id}
          longitude={p.coords[0]}
          latitude={p.coords[1]}
          anchor="center"
          style={{ zIndex: p.id === active ? 2 : 1 }}
        >
          <div className="place-marker" data-active={p.id === active || undefined}>
            <span className="place-dot" />
            <span className="place-label">{p.name}</span>
          </div>
        </Marker>
      ))}
    </>
  );
}
