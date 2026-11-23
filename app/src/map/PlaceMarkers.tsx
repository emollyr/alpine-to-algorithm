import { Marker } from "react-map-gl/maplibre";
import { places } from "@/content/places";
import { useStory } from "@/state/store";

/**
 * A dot for each place (content/places.ts). Its name shows when the dot is
 * hovered, or when a linked project is hovered or focused in the chapter panel
 * (`activePlace` in the store). Decoration like the rest of the map: the
 * chapter panel carries the content, so screen readers skip it.
 */
export function PlaceMarkers() {
  const active = useStory((s) => s.activePlace);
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
